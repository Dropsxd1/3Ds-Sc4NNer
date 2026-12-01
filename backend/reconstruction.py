import os
import cv2
import json
import time
import sqlite3
import subprocess
import numpy as np
import open3d as o3d
import trimesh

from pathlib import Path


def reconstruir(pasta_original, pasta_trabalho, atualizar):
    inicio = time.monotonic()

    pasta_trabalho = Path(pasta_trabalho).resolve()
    pasta_trabalho.mkdir(parents=True, exist_ok=True)

    imagens = pasta_trabalho / "imagens"
    sparse = pasta_trabalho / "sparse"
    modelo_txt = pasta_trabalho / "modelo_txt"
    banco = pasta_trabalho / "database.db"
    log = pasta_trabalho / "processamento.log"

    imagens.mkdir(exist_ok=True)
    sparse.mkdir(exist_ok=True)
    modelo_txt.mkdir(exist_ok=True)

    estatisticas = {}
    etapa = "Preparação"

    def salvar_estatisticas():
        estatisticas["tempo_segundos"] = round(
            time.monotonic() - inicio, 2
        )

        (pasta_trabalho / "estatisticas.json").write_text(
            json.dumps(estatisticas, indent=2),
            encoding="utf-8"
        )

    def executar(comando):
        with log.open("a", encoding="utf-8") as arquivo:
            arquivo.write("\n" + " ".join(comando) + "\n")
            arquivo.flush()

            ambiente = os.environ.copy()
            ambiente["QT_QPA_PLATFORM"] = "offscreen"

            subprocess.run(
                comando,
                stdout=arquivo,
                stderr=subprocess.STDOUT,
                env=ambiente,
                check=True,
                timeout=1800
            )

    def ler_banco_colmap():
        if not banco.exists():
            return

        consultas = {
            "caracteristicas": "SELECT SUM(rows) FROM keypoints",
            "correspondencias": "SELECT SUM(rows) FROM matches",
            "correspondencias_validas":
                "SELECT SUM(rows) FROM two_view_geometries",
            "pares_conectados":
                "SELECT COUNT(*) FROM two_view_geometries WHERE rows > 0"
        }

        with sqlite3.connect(banco) as conexao:
            for nome, consulta in consultas.items():
                try:
                    resultado = conexao.execute(consulta).fetchone()
                    estatisticas[nome] = resultado[0] or 0
                except sqlite3.Error:
                    pass

        salvar_estatisticas()

    try:
        atualizar(5, etapa)

        arquivos = sorted([
            arquivo for arquivo in Path(pasta_original).iterdir()
            if arquivo.suffix.lower() in [".jpg", ".jpeg", ".png"]
        ])

        estatisticas["imagens_capturadas"] = len(arquivos)

        quantidade = 0

        for arquivo in arquivos:
            imagem = cv2.imread(str(arquivo))

            if imagem is None:
                continue

            altura, largura = imagem.shape[:2]

            escala = min(1600 / max(largura, altura), 1.0)

            if escala < 1:
                imagem = cv2.resize(
                    imagem,
                    (
                        int(largura * escala),
                        int(altura * escala)
                    ),
                    interpolation=cv2.INTER_AREA
                )

            destino = imagens / f"foto_{quantidade:03d}.jpg"

            if cv2.imwrite(
                str(destino),
                imagem,
                [cv2.IMWRITE_JPEG_QUALITY, 98]
            ):
                quantidade += 1

        estatisticas["imagens_utilizadas"] = quantidade
        salvar_estatisticas()

        if quantidade < 8:
            raise RuntimeError(
                "São necessárias pelo menos 8 imagens válidas."
            )

        etapa = "Extração de características SIFT"
        atualizar(15, etapa)

        executar([
            "colmap", "feature_extractor",
            "--database_path", str(banco),
            "--image_path", str(imagens),
            "--ImageReader.single_camera", "1",
            "--SiftExtraction.use_gpu", "0",
            "--SiftExtraction.num_threads", "4",
            "--SiftExtraction.max_num_features", "8192",
            "--SiftExtraction.peak_threshold", "0.004"
        ])

        ler_banco_colmap()

        etapa = "Correspondência entre imagens"
        atualizar(35, etapa)

        executar([
            "colmap", "exhaustive_matcher",
            "--database_path", str(banco),
            "--SiftMatching.use_gpu", "0",
            "--SiftMatching.num_threads", "4",
            "--SiftMatching.guided_matching", "1"
        ])

        ler_banco_colmap()

        if estatisticas.get("pares_conectados", 0) == 0:
            raise RuntimeError(
                "Nenhum par de imagens possui "
                "correspondências geométricas válidas."
            )

        etapa = "Reconstrução fotogramétrica"
        atualizar(55, etapa)

        executar([
            "colmap", "mapper",
            "--database_path", str(banco),
            "--image_path", str(imagens),
            "--output_path", str(sparse),
            "--Mapper.num_threads", "4",
            "--Mapper.init_min_tri_angle", "8",
            "--Mapper.abs_pose_min_num_inliers", "20"
        ])

        modelos = [
            pasta for pasta in sparse.iterdir()
            if (pasta / "points3D.bin").exists()
        ]

        if not modelos:
            estatisticas["imagens_registradas"] = 0
            estatisticas["pontos_3d"] = 0

            raise RuntimeError(
                "O COLMAP não conseguiu reconstruir o objeto. "
                "Tente melhorar a sobreposição das fotografias."
            )

        # Escolhe o modelo com mais pontos 3D.
        def contar_pontos(pasta):
            with (pasta / "points3D.bin").open("rb") as arquivo:
                return int.from_bytes(arquivo.read(8), "little")

        def contar_imagens(pasta):
            with (pasta / "images.bin").open("rb") as arquivo:
                return int.from_bytes(
                    arquivo.read(8), "little"
                )

        modelos = [
            pasta for pasta in modelos
            if (pasta / "images.bin").exists()
        ]

        if not modelos:
            raise RuntimeError(
                "Nenhum modelo valido encontrado."
            )

        estatisticas["modelos_gerados"] = len(modelos)

        with log.open("a", encoding="utf-8") as arquivo:
            for candidato in modelos:
                arquivo.write(
                    f"Modelo {candidato.name}: "
                    f"{contar_imagens(candidato)} imagens, "
                    f"{contar_pontos(candidato)} pontos\\n"
                )

        modelo = max(
            modelos,
            key=lambda pasta: (
                contar_imagens(pasta),
                contar_pontos(pasta)
            )
        )

        estatisticas["modelo_selecionado"] = modelo.name

        executar([
            "colmap", "model_converter",
            "--input_path", str(modelo),
            "--output_path", str(modelo_txt),
            "--output_type", "TXT"
        ])

        with (modelo / "images.bin").open("rb") as arquivo:
            registradas = int.from_bytes(
                arquivo.read(8), "little"
            )

        estatisticas["imagens_registradas"] = registradas

        estatisticas["aproveitamento"] = round(
            registradas / quantidade * 100, 2
        )

        pontos = []
        cores = []
        erros = []
        observacoes = 0

        for linha in (
            modelo_txt / "points3D.txt"
        ).read_text().splitlines():

            if not linha.strip() or linha.startswith("#"):
                continue

            dados = linha.split()

            pontos.append([float(v) for v in dados[1:4]])
            cores.append([int(v) / 255 for v in dados[4:7]])
            erros.append(float(dados[7]))
            observacoes += len(dados[8:]) // 2

        estatisticas["pontos_3d"] = len(pontos)
        estatisticas["observacoes"] = observacoes

        if erros:
            estatisticas["erro_reprojecao"] = round(
                float(np.mean(erros)), 3
            )

        salvar_estatisticas()

        if len(pontos) < 30:
            raise RuntimeError(
                "A reconstrução possui poucos pontos 3D "
                "para tentar gerar uma malha."
            )

        etapa = "Tratamento da nuvem de pontos"
        atualizar(75, etapa)

        nuvem = o3d.geometry.PointCloud()

        nuvem.points = o3d.utility.Vector3dVector(
            np.asarray(pontos)
        )

        nuvem.colors = o3d.utility.Vector3dVector(
            np.asarray(cores)
        )

        o3d.io.write_point_cloud(
            str(pasta_trabalho / "nuvem.ply"),
            nuvem
        )

        nuvem, _ = nuvem.remove_statistical_outlier(
            nb_neighbors=15,
            std_ratio=2.0
        )

        estatisticas["pontos_filtrados"] = len(nuvem.points)

        if len(nuvem.points) < 30:
            raise RuntimeError(
                "Restaram poucos pontos após a limpeza da nuvem."
            )

        salvar_estatisticas()

        etapa = "Geração da malha tridimensional"
        atualizar(85, etapa)

        nuvem.estimate_normals()

        nuvem.orient_normals_consistent_tangent_plane(10)

        malha, densidades = (
            o3d.geometry.TriangleMesh
            .create_from_point_cloud_poisson(
                nuvem,
                depth=6
            )
        )

        densidades = np.asarray(densidades)

        malha.remove_vertices_by_mask(
            densidades < np.quantile(densidades, 0.05)
        )

        malha.compute_vertex_normals()

        estatisticas["vertices"] = len(malha.vertices)
        estatisticas["faces"] = len(malha.triangles)

        if len(malha.triangles) == 0:
            raise RuntimeError(
                "Não foi possível gerar uma malha válida."
            )

        etapa = "Exportação GLB"
        atualizar(95, etapa)

        argumentos = {
            "vertices": np.asarray(malha.vertices),
            "faces": np.asarray(malha.triangles),
            "process": False
        }

        if malha.has_vertex_colors():
            argumentos["vertex_colors"] = (
                np.asarray(malha.vertex_colors) * 255
            ).astype(np.uint8)

        resultado = trimesh.Trimesh(**argumentos)

        resultado.export(
            str(pasta_trabalho / "modelo.glb")
        )

        estatisticas["status"] = "COMPLETED"

        salvar_estatisticas()
        atualizar(100, "Concluído")

        return estatisticas

    except Exception as erro:
        ler_banco_colmap()

        estatisticas["status"] = "FAILED"
        estatisticas["etapa_erro"] = etapa
        estatisticas["erro"] = str(erro)

        salvar_estatisticas()

        with log.open("a", encoding="utf-8") as arquivo:
            arquivo.write(f"\nERRO: {erro}\n")

        raise
