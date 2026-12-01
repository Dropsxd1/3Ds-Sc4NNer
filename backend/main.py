import cv2
import json
import shutil
import sqlite3
import threading
import numpy as np

from pathlib import Path
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor

from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from reconstruction import reconstruir


app = FastAPI(
    title="3Ds-Sc4NNer API",
    version="1.0.0"
)

BASE = Path(__file__).resolve().parent
DADOS = BASE / "data"
IMAGENS = DADOS / "imagens"
RESULTADOS = DADOS / "resultados"
BANCO = DADOS / "scans.db"
FRONTEND = BASE.parent / "frontend" / "dist"

IMAGENS.mkdir(parents=True, exist_ok=True)
RESULTADOS.mkdir(parents=True, exist_ok=True)

MINIMO_IMAGENS = 8
MAXIMO_IMAGENS = 20

# Apenas uma reconstrução por vez.
fila = ThreadPoolExecutor(max_workers=1)
bloqueio = threading.Lock()


class NovoScan(BaseModel):
    nome: str


# =========================================
# BANCO DE DADOS
# =========================================

def conectar():
    conexao = sqlite3.connect(BANCO, timeout=30)
    conexao.row_factory = sqlite3.Row
    return conexao


def preparar_banco():
    with conectar() as conexao:
        conexao.execute("""
            CREATE TABLE IF NOT EXISTS scans (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nome TEXT NOT NULL,
                criado_em TEXT NOT NULL
            )
        """)

        colunas = [
            linha["name"]
            for linha in conexao.execute(
                "PRAGMA table_info(scans)"
            )
        ]

        novas_colunas = {
            "status": "TEXT DEFAULT 'CAPTURING'",
            "progresso": "INTEGER DEFAULT 0",
            "etapa": "TEXT DEFAULT 'Captura de imagens'",
            "erro": "TEXT"
        }

        for nome, tipo in novas_colunas.items():
            if nome not in colunas:
                conexao.execute(
                    f"ALTER TABLE scans ADD COLUMN {nome} {tipo}"
                )

        # Evita manter processamentos interrompidos
        # como se ainda estivessem executando.
        conexao.execute("""
            UPDATE scans
            SET status = 'FAILED',
                erro = 'Processamento interrompido',
                etapa = 'Execução interrompida'
            WHERE status IN ('PROCESSING', 'QUEUED')
        """)


preparar_banco()


def buscar_scan(scan_id):
    with conectar() as conexao:
        scan = conexao.execute(
            "SELECT * FROM scans WHERE id = ?",
            (scan_id,)
        ).fetchone()

    if scan is None:
        raise HTTPException(
            404, "Escaneamento não encontrado"
        )

    return dict(scan)


def atualizar_scan(scan_id, **campos):
    valores = list(campos.values())
    valores.append(scan_id)

    alteracoes = ", ".join(
        f"{campo} = ?" for campo in campos
    )

    with conectar() as conexao:
        conexao.execute(
            f"UPDATE scans SET {alteracoes} WHERE id = ?",
            valores
        )


def obter_imagens(scan_id):
    pasta = IMAGENS / str(scan_id)

    if not pasta.exists():
        return []

    return sorted([
        arquivo.name
        for arquivo in pasta.iterdir()
        if arquivo.is_file()
        and arquivo.suffix.lower() in (
            ".jpg", ".jpeg", ".png"
        )
    ])


def obter_estatisticas(scan_id):
    arquivo = (
        RESULTADOS / str(scan_id) / "estatisticas.json"
    )

    if not arquivo.exists():
        return {}

    try:
        return json.loads(
            arquivo.read_text(encoding="utf-8")
        )
    except (ValueError, OSError):
        return {}


def detalhes_scan(scan):
    scan_id = scan["id"]

    scan["total_imagens"] = len(
        obter_imagens(scan_id)
    )

    scan["estatisticas"] = obter_estatisticas(
        scan_id
    )

    scan["modelo_disponivel"] = (
        scan["status"] == "COMPLETED"
        and (
            RESULTADOS / str(scan_id) / "modelo.glb"
        ).exists()
    )

    return scan


def validar_edicao(scan):
    if scan["status"] in ("PROCESSING", "QUEUED"):
        raise HTTPException(
            409,
            "Aguarde o término do processamento."
        )


def invalidar_resultado(scan_id):
    pasta = RESULTADOS / str(scan_id)

    if pasta.exists():
        shutil.rmtree(pasta)

    atualizar_scan(
        scan_id,
        status="CAPTURING",
        progresso=0,
        etapa="Captura de imagens",
        erro=None
    )


# =========================================
# SISTEMA E GALERIA
# =========================================

@app.get("/health")
def health():
    return {
        "status": "ok",
        "sistema": "3Ds-Sc4NNer"
    }


@app.get("/scans")
def listar_scans():
    with conectar() as conexao:
        resultados = conexao.execute(
            "SELECT * FROM scans ORDER BY id DESC"
        ).fetchall()

    return [
        detalhes_scan(dict(scan))
        for scan in resultados
    ]


@app.post("/scans", status_code=201)
def criar_scan(scan: NovoScan):
    nome = scan.nome.strip()

    if not nome:
        raise HTTPException(
            400, "Informe o nome do objeto."
        )

    if len(nome) > 100:
        raise HTTPException(
            400, "O nome é muito longo."
        )

    data = datetime.now(timezone.utc).isoformat()

    with conectar() as conexao:
        cursor = conexao.execute("""
            INSERT INTO scans (
                nome,
                criado_em,
                status
            )
            VALUES (?, ?, 'CAPTURING')
        """, (nome, data))

        scan_id = cursor.lastrowid

    (IMAGENS / str(scan_id)).mkdir(exist_ok=True)

    return detalhes_scan(buscar_scan(scan_id))


@app.get("/scans/{scan_id}")
def consultar_scan(scan_id: int):
    return detalhes_scan(buscar_scan(scan_id))


@app.delete("/scans/{scan_id}")
def excluir_scan(scan_id: int):
    with bloqueio:
        scan = buscar_scan(scan_id)
        validar_edicao(scan)

        for pasta in (
            IMAGENS / str(scan_id),
            RESULTADOS / str(scan_id)
        ):
            if pasta.exists():
                shutil.rmtree(pasta)

        with conectar() as conexao:
            conexao.execute(
                "DELETE FROM scans WHERE id = ?",
                (scan_id,)
            )

    return {"mensagem": "Escaneamento excluído."}


# =========================================
# CAPTURA E FOTOGRAFIAS
# =========================================

@app.get("/scans/{scan_id}/imagens")
def listar_imagens(scan_id: int):
    buscar_scan(scan_id)

    imagens = obter_imagens(scan_id)

    return {
        "scan_id": scan_id,
        "total": len(imagens),
        "imagens": imagens
    }


@app.post("/scans/{scan_id}/imagens")
def receber_imagem(
    scan_id: int,
    arquivo: UploadFile = File(...)
):
    with bloqueio:
        scan = buscar_scan(scan_id)
        validar_edicao(scan)

        existentes = obter_imagens(scan_id)

        if len(existentes) >= MAXIMO_IMAGENS:
            raise HTTPException(
                400,
                "Limite de 20 fotografias atingido."
            )

        conteudo = arquivo.file.read(
            10 * 1024 * 1024 + 1
        )

        if len(conteudo) > 10 * 1024 * 1024:
            raise HTTPException(
                400, "Imagem muito grande."
            )

        imagem = cv2.imdecode(
            np.frombuffer(conteudo, dtype=np.uint8),
            cv2.IMREAD_COLOR
        )

        if imagem is None:
            raise HTTPException(
                400, "Imagem inválida."
            )

        imagem = cv2.resize(
            imagem, (1280, 720)
        )

        pasta = IMAGENS / str(scan_id)
        pasta.mkdir(exist_ok=True)

        numero = 1

        while (
            pasta / f"foto_{numero:03d}.jpg"
        ).exists():
            numero += 1

        nome = f"foto_{numero:03d}.jpg"
        caminho = pasta / nome

        if not cv2.imwrite(str(caminho), imagem):
            raise HTTPException(
                500, "Erro ao salvar a fotografia."
            )

        invalidar_resultado(scan_id)

        return {
            "arquivo": nome,
            "total": len(obter_imagens(scan_id))
        }


def caminho_imagem(scan_id, arquivo):
    buscar_scan(scan_id)

    if (
        arquivo != Path(arquivo).name
        or Path(arquivo).suffix.lower()
        not in (".jpg", ".jpeg", ".png")
    ):
        raise HTTPException(
            400, "Nome de arquivo inválido."
        )

    caminho = IMAGENS / str(scan_id) / arquivo

    if not caminho.is_file():
        raise HTTPException(
            404, "Imagem não encontrada."
        )

    return caminho


@app.get("/scans/{scan_id}/imagens/{arquivo}")
def visualizar_imagem(scan_id: int, arquivo: str):
    return FileResponse(
        caminho_imagem(scan_id, arquivo)
    )


@app.delete("/scans/{scan_id}/imagens/{arquivo}")
def excluir_imagem(scan_id: int, arquivo: str):
    with bloqueio:
        scan = buscar_scan(scan_id)
        validar_edicao(scan)

        caminho = caminho_imagem(scan_id, arquivo)
        caminho.unlink()

        invalidar_resultado(scan_id)

    return {
        "mensagem": "Imagem excluída.",
        "total": len(obter_imagens(scan_id))
    }


# =========================================
# PROCESSAMENTO TRIDIMENSIONAL
# =========================================

def processar_scan(scan_id):
    pasta_original = IMAGENS / str(scan_id)
    pasta_trabalho = RESULTADOS / str(scan_id)

    try:
        atualizar_scan(
            scan_id,
            status="PROCESSING",
            progresso=0,
            etapa="Iniciando reconstrução",
            erro=None
        )

        def atualizar(progresso, etapa):
            atualizar_scan(
                scan_id,
                progresso=progresso,
                etapa=etapa
            )

        reconstruir(
            pasta_original,
            pasta_trabalho,
            atualizar
        )

        atualizar_scan(
            scan_id,
            status="COMPLETED",
            progresso=100,
            etapa="Reconstrução concluída"
        )

    except Exception as erro:
        atualizar_scan(
            scan_id,
            status="FAILED",
            erro=str(erro)
        )


@app.post("/scans/{scan_id}/processar")
def iniciar_processamento(scan_id: int):
    with bloqueio:
        scan = buscar_scan(scan_id)
        validar_edicao(scan)

        quantidade = len(obter_imagens(scan_id))

        if quantidade < MINIMO_IMAGENS:
            raise HTTPException(
                400,
                "Capture pelo menos 8 fotografias."
            )

        # Limpa arquivos de tentativas anteriores.
        pasta = RESULTADOS / str(scan_id)

        if pasta.exists():
            shutil.rmtree(pasta)

        pasta.mkdir(parents=True, exist_ok=True)

        atualizar_scan(
            scan_id,
            status="QUEUED",
            progresso=0,
            etapa="Aguardando processamento",
            erro=None
        )

        fila.submit(processar_scan, scan_id)

    return detalhes_scan(buscar_scan(scan_id))


@app.get("/scans/{scan_id}/status")
def consultar_status(scan_id: int):
    return detalhes_scan(buscar_scan(scan_id))


@app.get("/scans/{scan_id}/estatisticas")
def consultar_estatisticas(scan_id: int):
    buscar_scan(scan_id)

    return obter_estatisticas(scan_id)


@app.get("/scans/{scan_id}/logs")
def consultar_logs(scan_id: int):
    buscar_scan(scan_id)

    arquivo = (
        RESULTADOS / str(scan_id) / "processamento.log"
    )

    if not arquivo.exists():
        return {"logs": ""}

    return {
        "logs": arquivo.read_text(
            encoding="utf-8",
            errors="replace"
        )[-30000:]
    }


# =========================================
# MODELOS TRIDIMENSIONAIS
# =========================================

@app.get("/scans/{scan_id}/modelo")
def visualizar_modelo(scan_id: int):
    scan = buscar_scan(scan_id)

    arquivo = (
        RESULTADOS / str(scan_id) / "modelo.glb"
    )

    if (
        scan["status"] != "COMPLETED"
        or not arquivo.exists()
    ):
        raise HTTPException(
            404, "Modelo 3D indisponível."
        )

    return FileResponse(
        arquivo,
        media_type="model/gltf-binary"
    )


@app.get("/scans/{scan_id}/download")
def baixar_modelo(scan_id: int):
    scan = buscar_scan(scan_id)

    arquivo = (
        RESULTADOS / str(scan_id) / "modelo.glb"
    )

    if (
        scan["status"] != "COMPLETED"
        or not arquivo.exists()
    ):
        raise HTTPException(
            404, "Modelo 3D indisponível."
        )

    return FileResponse(
        arquivo,
        filename=f"scan_{scan_id}.glb",
        media_type="model/gltf-binary"
    )


@app.get("/scans/{scan_id}/nuvem")
def baixar_nuvem(scan_id: int):
    buscar_scan(scan_id)

    arquivo = (
        RESULTADOS / str(scan_id) / "nuvem.ply"
    )

    if not arquivo.exists():
        raise HTTPException(
            404, "Nuvem de pontos indisponível."
        )

    return FileResponse(
        arquivo,
        filename=f"nuvem_{scan_id}.ply"
    )


# =========================================
# FRONTEND REACT
# =========================================

if FRONTEND.exists():
    app.mount(
        "/",
        StaticFiles(
            directory=str(FRONTEND),
            html=True
        ),
        name="frontend"
    )
else:
    @app.get("/")
    def inicio():
        return {
            "mensagem": "Backend funcionando",
            "documentacao": "/docs"
        }
