# 3Ds-Sc4NNer

Sistema web de digitalização e reconstrução tridimensional
de objetos físicos por fotogrametria.

![Python](https://img.shields.io/badge/Python-3.12-blue)
![React](https://img.shields.io/badge/React-Frontend-61DAFB)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688)
![COLMAP](https://img.shields.io/badge/COLMAP-3.9.1-orange)
![Open3D](https://img.shields.io/badge/Open3D-Reconstruction-blue)
![Three.js](https://img.shields.io/badge/Three.js-Viewer-black)
![SQLite](https://img.shields.io/badge/SQLite-Database-003B57)
![WSL2](https://img.shields.io/badge/WSL2-Ubuntu-E95420)

## Informações acadêmicas

- Autor: Allef Ramos Nascimento
- RA: 172416353
- Curso: Ciência da Computação
- Instituição: UniCuritiba
- Disciplina: Computação Gráfica e Realidade Virtual
- Avaliação: A3
- Ano: 2026

## Sobre o projeto

O 3Ds-Sc4NNer é uma aplicação web que permite obter
representações tridimensionais de objetos físicos a partir
de fotografias realizadas em diferentes ângulos.

As imagens podem ser capturadas diretamente pela webcam
ou enviadas pelo usuário através do navegador.

O processamento utiliza técnicas de visão computacional,
fotogrametria, reconstrução de nuvens de pontos e geração
de malhas tridimensionais.

Os modelos são exportados no formato GLB e visualizados
interativamente através do Three.js.

## Funcionalidades

- Galeria de escaneamentos.
- Cadastro e exclusão de projetos.
- Captura de fotografias pela webcam.
- Upload de múltiplas fotografias.
- Suporte a JPG, JPEG, PNG e WEBP.
- Padronização das imagens.
- Visualização e exclusão de fotografias.
- Fila de processamento.
- Indicador de progresso.
- Reconstrução fotogramétrica com COLMAP.
- Geração experimental de malha com Open3D.
- Exportação em formato GLB.
- Visualização tridimensional interativa.
- Rotação, zoom e movimentação do modelo.
- Download da malha GLB.
- Download da nuvem de pontos PLY.
- Dashboard de estatísticas.
- Tratamento de falhas.
- Consulta de logs técnicos.
- Persistência local em SQLite.
- Temas claro, escuro e sistema.
- Inicialização automática pelo systemd.

## Tecnologias

| Tecnologia | Responsabilidade |
|---|---|
| Python | Linguagem do backend |
| FastAPI | API REST |
| Uvicorn | Servidor web |
| OpenCV | Processamento de imagens |
| COLMAP | Reconstrução fotogramétrica |
| Open3D | Nuvens de pontos e malhas |
| Trimesh | Exportação GLB |
| NumPy | Manipulação de dados numéricos |
| SQLite | Banco de dados |
| React | Interface web |
| Vite | Compilação do frontend |
| Three.js | Visualização 3D |
| WSL2 | Ambiente Linux |
| systemd | Inicialização automática |
| Git | Controle de versão |

## Arquitetura

```mermaid
flowchart TD
    A[Webcam ou upload] --> B[React]
    B --> C[FastAPI]
    C --> D[SQLite]
    C --> E[OpenCV]
    E --> F[COLMAP - SIFT e Matching]
    F --> G[Reconstrucao esparsa]
    G --> H[Open3D]
    H --> I[Trimesh - GLB]
    I --> J[Three.js]
    F --> K[Estatisticas e logs]
    G --> K
    H --> K
    K --> B
```

## Pipeline de reconstrução

1. Recebimento das fotografias.
2. Validação e padronização das imagens.
3. Extração de características SIFT.
4. Correspondência entre imagens.
5. Verificação geométrica.
6. Reconstrução esparsa.
7. Geração da nuvem de pontos.
8. Filtragem da geometria.
9. Reconstrução de superfície por Poisson.
10. Exportação GLB.
11. Visualização no navegador.

A versão atual utiliza processamento por CPU e
reconstrução esparsa. Não é necessário possuir uma
GPU NVIDIA para executar esta versão.

## Dashboard de estatísticas

O sistema apresenta dados reais extraídos durante o
processamento:

- Quantidade de fotografias capturadas.
- Fotografias utilizadas.
- Fotografias registradas.
- Percentual de aproveitamento.
- Características SIFT.
- Correspondências entre imagens.
- Correspondências geometricamente verificadas.
- Pares de imagens conectados.
- Pontos tridimensionais.
- Observações dos pontos.
- Erro médio de reprojeção.
- Pontos após filtragem.
- Vértices e faces da malha.
- Tempo de processamento.

## Estados do processamento

| Estado | Descrição |
|---|---|
| CAPTURING | Coleta de fotografias |
| QUEUED | Aguardando processamento |
| PROCESSING | Reconstrução em execução |
| COMPLETED | Arquivo GLB gerado |
| FAILED | Falha durante o processamento |

O estado COMPLETED indica a conclusão técnica do
pipeline, mas não garante fidelidade geométrica ao
objeto original.

## Estrutura do projeto

```text
3Ds-Sc4NNer/
├── backend/
│   ├── main.py
│   ├── reconstruction.py
│   ├── requirements.txt
│   └── data/
│       ├── scans.db
│       ├── imagens/
│       └── resultados/
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── App.css
│   │   ├── index.css
│   │   ├── main.jsx
│   │   └── ModelViewer.jsx
│   ├── package.json
│   ├── package-lock.json
│   └── vite.config.js
├── scripts/
│   └── install.sh
├── docs/
├── .gitignore
└── README.md
```

A pasta data é criada automaticamente e não é
versionada no GitHub.

## Instalação do zero

### 1. Requisitos recomendados

- Windows 10 ou Windows 11 com suporte ao WSL2.
- Ubuntu 24.04 LTS.
- Python 3.12.
- Node.js 26.
- Navegador Chrome ou Edge atualizado.
- Conexão com a internet durante a instalação.
- Webcam opcional.
- Espaço em disco para imagens e modelos.

### 2. Instalar WSL2

Abra o PowerShell como administrador:

```powershell
wsl --install -d Ubuntu-24.04
```

Reinicie o computador caso seja solicitado.

Abra o Ubuntu e configure um usuário e senha.

### 3. Habilitar systemd

No terminal do Ubuntu:

```bash
sudo nano /etc/wsl.conf
```

Adicione ou ajuste a seção:

```ini
[boot]
systemd=true
```

Preserve as outras configurações existentes.

Salve o arquivo e execute no PowerShell:

```powershell
wsl --shutdown
wsl -d Ubuntu-24.04
```

### 4. Clonar o repositório

No Ubuntu:

```bash
sudo apt update
sudo apt install -y git curl

mkdir -p ~/projects
cd ~/projects

git clone https://github.com/Dropsxd1/3Ds-Sc4NNer.git

cd 3Ds-Sc4NNer
```

### 5. Executar instalação automática

```bash
bash scripts/install.sh
```

O instalador configura:

- Dependências do Ubuntu.
- COLMAP.
- Node.js e NPM.
- Ambiente virtual Python.
- Dependências do backend.
- Dependências do frontend.
- Compilação React.
- Serviço systemd.
- Inicialização automática.

### 6. Acessar a aplicação

No navegador do Windows:

- Sistema: http://localhost:8000
- Documentação da API: http://localhost:8000/docs
- Verificação do servidor: http://localhost:8000/health

## Inicialização diária

Após ligar o computador, execute no PowerShell:

```powershell
wsl -d Ubuntu-24.04
```

Se estiver utilizando outra distribuição como padrão:

```powershell
wsl
```

A aplicação será iniciada automaticamente pelo systemd.

Mantenha uma sessão WSL aberta durante a utilização.

## Gerenciamento do serviço

Verificar o estado:

```bash
systemctl status sc4nner.service
```

Iniciar:

```bash
sudo systemctl start sc4nner.service
```

Parar:

```bash
sudo systemctl stop sc4nner.service
```

Reiniciar:

```bash
sudo systemctl restart sc4nner.service
```

Consultar logs:

```bash
sudo journalctl -u sc4nner.service -n 100 --no-pager
```

Acompanhar logs em tempo real:

```bash
sudo journalctl -u sc4nner.service -f
```

## Atualização do projeto

```bash
cd ~/projects/3Ds-Sc4NNer

git pull --ff-only

backend/.venv/bin/python -m pip install \
    -r backend/requirements.txt

cd frontend

npm ci
npm run build

sudo systemctl restart sc4nner.service
```

## Utilização

1. Acesse a aplicação.
2. Crie um novo escaneamento.
3. Ative a webcam ou selecione Enviar imagens.
4. Capture ou envie fotografias de diferentes ângulos.
5. Revise as fotografias.
6. Clique em Gerar modelo 3D.
7. Acompanhe o progresso.
8. Consulte as estatísticas.
9. Visualize ou baixe o modelo GLB.

Configuração atual:

- Mínimo: 8 fotografias.
- Recomendado: 12 a 16 fotografias.
- Máximo: 20 fotografias.
- Resolução de processamento: 1280 x 720.

## Recomendações para captura

- Utilize objetos com detalhes e textura visual.
- Evite superfícies transparentes e reflexivas.
- Mantenha iluminação constante.
- Evite fotografias desfocadas.
- Garanta sobreposição entre imagens consecutivas.
- Capture diferentes ângulos e alturas.
- Utilize fundo uniforme e sem textura.

Quando a câmera permanece fixa e o objeto gira,
características presentes no fundo podem interferir
na reconstrução fotogramétrica.

## Backup dos dados

Os dados locais estão armazenados em:

```text
backend/data/
```

Essa pasta contém o banco SQLite, fotografias,
modelos, estatísticas e logs.

Para transferir os dados para outra máquina,
copie essa pasta com o serviço parado.

Criação do backup:

```bash
sudo systemctl stop sc4nner.service

cd ~/projects/3Ds-Sc4NNer

tar -czf ~/sc4nner-dados.tar.gz -C backend data

sudo systemctl start sc4nner.service
```

Restauração após instalar o projeto na nova estação:

```bash
sudo systemctl stop sc4nner.service

cd ~/projects/3Ds-Sc4NNer

mv backend/data "backend/data-anterior-$(date +%s)"

tar -xzf ~/sc4nner-dados.tar.gz -C backend

sudo systemctl start sc4nner.service
```

Não publique bancos de dados, fotografias pessoais
ou modelos privados diretamente no repositório público.

## Resultados experimentais

Em um dos testes realizados com 15 fotografias,
o pipeline apresentou os seguintes resultados:

| Indicador | Resultado |
|---|---:|
| Fotografias utilizadas | 15 |
| Fotografias registradas | 2 |
| Aproveitamento | 13,33% |
| Características SIFT | 6548 |
| Correspondências | 2217 |
| Correspondências verificadas | 1948 |
| Pares conectados | 22 |
| Pontos 3D esparsos | 325 |
| Pontos após filtragem | 308 |
| Observações | 650 |
| Erro médio de reprojeção | 0,318 px |
| Vértices | 1669 |
| Faces | 3193 |
| Tempo de processamento | 5,77 segundos |

O teste confirmou a execução integrada do pipeline,
a geração de um arquivo GLB e sua visualização web.

A geometria obtida foi parcial, devido ao baixo
aproveitamento das fotografias.

## Limitações atuais

- Reconstrução esparsa por CPU.
- Qualidade dependente das fotografias.
- Malha gerada por interpolação da nuvem esparsa.
- Ausência de reconstrução densa nesta versão.
- Ausência de autenticação.
- Processamento de um objeto por vez.
- Fila de processamento mantida em memória.
- Aplicação destinada ao uso local e acadêmico.

## Melhorias futuras

- Reconstrução densa com aceleração CUDA.
- Segmentação automática do objeto.
- Detecção de fotografias desfocadas.
- Avaliação da qualidade da reconstrução.
- Melhor aproveitamento das imagens.
- Reconstrução com maior quantidade de fotografias.
- Texturização de maior qualidade.
- Autenticação de usuários.

## Referências e documentação

- Python: https://docs.python.org/3/
- FastAPI: https://fastapi.tiangolo.com/
- Uvicorn: https://www.uvicorn.org/
- OpenCV: https://docs.opencv.org/4.x/
- COLMAP: https://colmap.github.io/
- Open3D: https://www.open3d.org/docs/
- Trimesh: https://trimesh.org/
- NumPy: https://numpy.org/doc/
- SQLite: https://www.sqlite.org/docs.html
- React: https://react.dev/
- Vite: https://vite.dev/
- Three.js: https://threejs.org/docs/
- glTF: https://www.khronos.org/gltf/
- Node.js: https://nodejs.org/
- WSL: https://learn.microsoft.com/pt-br/windows/wsl/
- Systemd no WSL: https://learn.microsoft.com/pt-br/windows/wsl/systemd
- Git: https://git-scm.com/doc

---

Projeto acadêmico desenvolvido para a disciplina de
Computação Gráfica e Realidade Virtual do curso de
Ciência da Computação do UniCuritiba.


## Modos de visualização tridimensional

O visualizador disponibiliza três modos:

- Sólido: modelo GLB com superfícies, cores e iluminação.
- Malha: representação wireframe das faces triangulares.
- Pontos: nuvem esparsa original do COLMAP em formato PLY.

O modo de pontos permite ajustar o tamanho dos pontos.

A alternância preserva a posição da câmera e o zoom,
sem necessidade de executar novamente a reconstrução.

Tecnologias utilizadas:

- GLTFLoader
- PLYLoader
- MeshBasicMaterial (wireframe)
- PointsMaterial
- OrbitControls
