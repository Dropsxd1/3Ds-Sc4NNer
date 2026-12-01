import { useEffect, useRef, useState } from 'react'
import ModelViewer from './ModelViewer'
import './App.css'

const estados = {
  CAPTURING: 'Capturando',
  QUEUED: 'Na fila',
  PROCESSING: 'Processando',
  COMPLETED: 'Concluído',
  FAILED: 'Falhou'
}

const metricas = [
  ['imagens_capturadas', 'Imagens capturadas'],
  ['imagens_utilizadas', 'Imagens processadas'],
  ['imagens_registradas', 'Imagens registradas'],
  ['aproveitamento', 'Aproveitamento', '%'],
  ['caracteristicas', 'Características SIFT'],
  ['correspondencias', 'Correspondências'],
  ['correspondencias_validas', 'Correspondências válidas'],
  ['pares_conectados', 'Pares conectados'],
  ['pontos_3d', 'Pontos 3D esparsos'],
  ['observacoes', 'Observações dos pontos'],
  ['erro_reprojecao', 'Erro médio de reprojeção', ' px'],
  ['pontos_filtrados', 'Pontos após filtragem'],
  ['vertices', 'Vértices da malha'],
  ['faces', 'Faces da malha'],
  ['tempo_segundos', 'Tempo de processamento', ' s']
]

async function api(url, opcoes) {
  const resposta = await fetch(url, opcoes)

  const dados = await resposta.json()

  if (!resposta.ok) {
    throw new Error(
      typeof dados.detail === 'string'
        ? dados.detail
        : 'Erro na comunicação com o servidor.'
    )
  }

  return dados
}

function App() {
  const [tema, setTema] = useState(
    localStorage.getItem('sc4nner-tema') || 'system'
  )

  useEffect(() => {
    const sistema = window.matchMedia(
      '(prefers-color-scheme: dark)'
    )

    function aplicarTema() {
      const temaAtual = tema === 'system'
        ? (sistema.matches ? 'dark' : 'light')
        : tema

      document.documentElement.dataset.theme = temaAtual

      localStorage.setItem('sc4nner-tema', tema)
    }

    aplicarTema()

    sistema.addEventListener('change', aplicarTema)

    return () => {
      sistema.removeEventListener('change', aplicarTema)
    }
  }, [tema])

  const [scans, setScans] = useState([])
  const [scan, setScan] = useState(null)
  const [nome, setNome] = useState('')
  const [imagens, setImagens] = useState([])
  const [erro, setErro] = useState('')
  const [logs, setLogs] = useState('')
  const [mostrarLogs, setMostrarLogs] = useState(false)
  const [cameraAtiva, setCameraAtiva] = useState(false)
  const [ocupado, setOcupado] = useState(false)

  const seletorArquivos = useRef(null)
  const video = useRef(null)
  const stream = useRef(null)

  const processando = scan && [
    'QUEUED', 'PROCESSING'
  ].includes(scan.status)

  async function carregarGaleria() {
    const dados = await api('/scans')
    setScans(dados)
  }

  async function atualizarScan(id) {
    const dados = await api(`/scans/${id}`)
    setScan(dados)
  }

  async function carregarImagens(id) {
    const dados = await api(`/scans/${id}/imagens`)
    setImagens(dados.imagens)
  }

  function pararCamera() {
    stream.current?.getTracks().forEach(track => track.stop())
    stream.current = null
    setCameraAtiva(false)
  }

  useEffect(() => {
    carregarGaleria().catch(e => setErro(e.message))

    return () => {
      stream.current?.getTracks().forEach(track => track.stop())
    }
  }, [])

  useEffect(() => {
    if (!processando || !scan) return

    const id = scan.id

    const intervalo = setInterval(async () => {
      try {
        await atualizarScan(id)
        await carregarGaleria()
      } catch (e) {
        setErro(e.message)
      }
    }, 1500)

    return () => clearInterval(intervalo)
  }, [scan?.id, scan?.status, processando])

  useEffect(() => {
    if (cameraAtiva && video.current && stream.current) {
      video.current.srcObject = stream.current
    }
  }, [cameraAtiva])

  async function abrirScan(item) {
    pararCamera()

    setErro('')
    setLogs('')
    setMostrarLogs(false)

    try {
      await atualizarScan(item.id)
      await carregarImagens(item.id)
    } catch (e) {
      setErro(e.message)
    }
  }

  async function criarScan(evento) {
    evento.preventDefault()

    if (!nome.trim()) return

    try {
      setErro('')

      const novo = await api('/scans', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ nome: nome.trim() })
      })

      setNome('')

      await carregarGaleria()
      await abrirScan(novo)
    } catch (e) {
      setErro(e.message)
    }
  }

  async function iniciarCamera() {
    try {
      setErro('')

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          'A webcam precisa de localhost ou uma conexão HTTPS.'
        )
      }

      stream.current = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          aspectRatio: { ideal: 16 / 9 }
        },
        audio: false
      })

      setCameraAtiva(true)

    } catch (e) {
      setErro('Não foi possível acessar a webcam: ' + e.message)
    }
  }

  async function capturar() {
    if (!video.current || !scan || ocupado) return

    if (video.current.readyState < 2) {
      setErro('Aguarde a imagem da webcam.')
      return
    }

    setOcupado(true)

    try {
      setErro('')

      const canvas = document.createElement('canvas')

      canvas.width = 1280
      canvas.height = 720

      canvas.getContext('2d').drawImage(
        video.current,
        0, 0, 1280, 720
      )

      const blob = await new Promise(resolve => {
        canvas.toBlob(resolve, 'image/jpeg', 0.95)
      })

      if (!blob) throw new Error('Falha ao capturar imagem.')

      const formulario = new FormData()
      formulario.append('arquivo', blob, 'captura.jpg')

      await api(`/scans/${scan.id}/imagens`, {
        method: 'POST',
        body: formulario
      })

      await carregarImagens(scan.id)
      await atualizarScan(scan.id)
      await carregarGaleria()

    } catch (e) {
      setErro(e.message)
    } finally {
      setOcupado(false)
    }
  }

  async function enviarImagens(evento) {
    const arquivos = Array.from(evento.target.files || [])
    evento.target.value = ''

    if (!arquivos.length || !scan || ocupado) return

    if (arquivos.length + imagens.length > 20) {
      setErro('O limite total é de 20 fotografias.')
      return
    }

    setOcupado(true)
    setErro('')

    try {
      for (const arquivo of arquivos) {
        const formulario = new FormData()
        formulario.append('arquivo', arquivo)

        await api(`/scans/${scan.id}/imagens`, {
          method: 'POST',
          body: formulario
        })
      }

    } catch (e) {
      setErro('Erro no envio: ' + e.message)

    } finally {
      try {
        await carregarImagens(scan.id)
        await atualizarScan(scan.id)
        await carregarGaleria()
      } catch (e) {
        setErro(e.message)
      }

      setOcupado(false)
    }
  }

  async function excluirImagem(arquivo) {
    try {
      await api(
        `/scans/${scan.id}/imagens/${encodeURIComponent(arquivo)}`,
        { method: 'DELETE' }
      )

      await carregarImagens(scan.id)
      await atualizarScan(scan.id)
      await carregarGaleria()

    } catch (e) {
      setErro(e.message)
    }
  }

  async function processar() {
    pararCamera()

    try {
      setErro('')
      setLogs('')
      setMostrarLogs(false)

      const resultado = await api(
        `/scans/${scan.id}/processar`,
        { method: 'POST' }
      )

      setScan(resultado)
      await carregarGaleria()

    } catch (e) {
      setErro(e.message)
    }
  }

  async function excluirScan() {
    if (!confirm('Excluir este escaneamento e todos os seus arquivos?')) {
      return
    }

    try {
      await api(`/scans/${scan.id}`, {
        method: 'DELETE'
      })

      pararCamera()
      setScan(null)
      setImagens([])
      await carregarGaleria()

    } catch (e) {
      setErro(e.message)
    }
  }

  async function consultarLogs() {
    try {
      const dados = await api(`/scans/${scan.id}/logs`)
      setLogs(dados.logs)
      setMostrarLogs(true)
    } catch (e) {
      setErro(e.message)
    }
  }

  function voltar() {
    pararCamera()
    setScan(null)
    setErro('')
    carregarGaleria().catch(e => setErro(e.message))
  }

  const estatisticas = scan?.estatisticas || {}

  return (
    <div className="aplicacao">
      <header className="topo">
        <div className="marca" onClick={voltar}>
          <span className="logo">◇</span>

          <div>
            <h1>3Ds-Sc4NNer</h1>
            <small>Sistema de reconstrução tridimensional</small>
          </div>
        </div>

        <div className="header-direita">
          <div className="seletor-tema">
            {[
              ['light', '☀', 'Claro'],
              ['dark', '☾', 'Escuro'],
              ['system', '▣', 'Sistema']
            ].map(([valor, icone, titulo]) => (
              <button
                key={valor}
                className={tema === valor ? 'tema-ativo' : ''}
                onClick={() => setTema(valor)}
                title={titulo}
                aria-label={titulo}
                aria-pressed={tema === valor}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {valor === 'light' && (
                    <>
                      <circle cx="12" cy="12" r="4" />
                      <path d="M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2" />
                    </>
                  )}

                  {valor === 'dark' && (
                    <path d="M20.9 13.35A9 9 0 0 1 10.65 3.1 9 9 0 1 0 20.9 13.35Z" />
                  )}

                  {valor === 'system' && (
                    <>
                      <rect x="2" y="3" width="20" height="14" rx="2" />
                      <path d="M12 17v5 M8 22h8" />
                    </>
                  )}
                </svg>
              </button>
            ))}
          </div>

          <span className="identificacao">
            UniCuritiba · Computação Gráfica
          </span>
        </div>
      </header>

      <main className="conteudo">
        {erro && (
          <div className="alerta">
            {erro}
            <button onClick={() => setErro('')}>Fechar</button>
          </div>
        )}

        {!scan ? (
          <>
            <div className="titulo-pagina">
              <div>
                <span className="sobretitulo">PAINEL PRINCIPAL</span>
                <h2>Meus escaneamentos</h2>
                <p>Digitalize objetos físicos utilizando fotogrametria.</p>
              </div>
            </div>

            <div className="resumo">
              <article>
                <small>Total de projetos</small>
                <strong>{scans.length}</strong>
              </article>

              <article>
                <small>Modelos concluídos</small>
                <strong>
                  {scans.filter(s => s.status === 'COMPLETED').length}
                </strong>
              </article>

              <article>
                <small>Em processamento</small>
                <strong>
                  {scans.filter(s =>
                    ['PROCESSING', 'QUEUED'].includes(s.status)
                  ).length}
                </strong>
              </article>

              <article>
                <small>Falhas registradas</small>
                <strong>
                  {scans.filter(s => s.status === 'FAILED').length}
                </strong>
              </article>
            </div>

            <form className="painel formulario" onSubmit={criarScan}>
              <h3>Novo escaneamento</h3>

              <div className="linha">
                <input
                  placeholder="Informe o nome do objeto"
                  value={nome}
                  onChange={e => setNome(e.target.value)}
                  required
                />

                <button>+ Criar escaneamento</button>
              </div>
            </form>

            <h3>Galeria de projetos</h3>

            <div className="galeria">
              {scans.map(item => (
                <article
                  className="cartao"
                  key={item.id}
                  onClick={() => abrirScan(item)}
                >
                  <div className="cartao-preview">◇</div>

                  <div className="cartao-corpo">
                    <span className={'status ' + item.status}>
                      {estados[item.status]}
                    </span>

                    <h3>{item.nome}</h3>

                    <p>{item.total_imagens} fotografias</p>

                    <small>
                      {new Date(item.criado_em).toLocaleString('pt-BR')}
                    </small>
                  </div>
                </article>
              ))}
            </div>

            {!scans.length && <p>Nenhum escaneamento cadastrado.</p>}
          </>
        ) : (
          <>
            <button className="secundario" onClick={voltar}>
              ← Voltar à galeria
            </button>

            <div className="titulo-pagina">
              <div>
                <span className="sobretitulo">
                  ESCANEAMENTO #{scan.id}
                </span>

                <h2>{scan.nome}</h2>

                <span className={'status ' + scan.status}>
                  {estados[scan.status]}
                </span>
              </div>

              <button
                className="perigo"
                disabled={processando || ocupado}
                onClick={excluirScan}
              >
                Excluir projeto
              </button>
            </div>

            {scan.status === 'FAILED' && (
              <section className="falha">
                <h3>⚠ Falha na reconstrução</h3>

                <p>{scan.erro}</p>

                <p>
                  Etapa: {estatisticas.etapa_erro || scan.etapa}
                </p>

                <h4>Recomendações para uma nova tentativa</h4>

                <ul>
                  <li>Utilize objetos foscos e com detalhes visuais.</li>
                  <li>Mantenha iluminação constante.</li>
                  <li>Reduza a rotação entre fotografias.</li>
                  <li>Evite imagens desfocadas e fundos com detalhes.</li>
                  <li>Confira as correspondências e os pontos 3D abaixo.</li>
                </ul>
              </section>
            )}

            {processando && (
              <section className="painel">
                <h3>Reconstrução em andamento</h3>

                <p>{scan.etapa}</p>

                <progress
                  value={scan.progresso}
                  max="100"
                />

                <strong>{scan.progresso}%</strong>

                <p>
                  O progresso é aproximado e representa as etapas
                  do processamento.
                </p>
              </section>
            )}

            {scan.modelo_disponivel && (
              <section className="painel">
                <h3>Modelo tridimensional</h3>

                <ModelViewer
                  url={`/scans/${scan.id}/modelo`}
                />

                <div className="linha acoes">
                  <a
                    className="botao"
                    href={`/scans/${scan.id}/download`}
                  >
                    Baixar modelo GLB
                  </a>

                  <a
                    className="botao secundario"
                    href={`/scans/${scan.id}/nuvem`}
                  >
                    Baixar nuvem PLY
                  </a>
                </div>
              </section>
            )}

            {Object.keys(estatisticas).length > 0 && (
              <section className="painel">
                <h3>Estatísticas da reconstrução</h3>

                <p>
                  Dados obtidos durante a execução do COLMAP e Open3D.
                </p>

                <div className="metricas">
                  {metricas.map(([chave, titulo, unidade]) => (
                    <article key={chave}>
                      <small>{titulo}</small>

                      <strong>
                        {estatisticas[chave] != null
                          ? Number(estatisticas[chave]).toLocaleString('pt-BR')
                            + (unidade || '')
                          : '—'}
                      </strong>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {!processando && (
              <section className="painel">
                <h3>Captura de fotografias</h3>

                <p>
                  {imagens.length} de 20 fotografias ·
                  Mínimo: 8 · Recomendado: 12 a 16
                </p>

                <progress value={imagens.length} max="20" />

                <input
                  type="file"
                  multiple
                  accept=".jpg,.jpeg,.png,.webp"
                  ref={seletorArquivos}
                  onChange={enviarImagens}
                  style={{ display: 'none' }}
                />

                <div className="linha">

                {cameraAtiva ? (
                  <div className="camera">
                    <video ref={video} autoPlay playsInline muted />

                    <div className="linha acoes">
                      <button
                        disabled={imagens.length >= 20 || ocupado}
                        onClick={capturar}
                      >
                        ● Capturar fotografia
                      </button>

                      <button
                        className="secundario"
                        onClick={pararCamera}
                      >
                        Desligar webcam
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    disabled={ocupado}
                    onClick={iniciarCamera}
                  >
                    Ativar webcam
                  </button>
                )}

                <button
                  className="secundario"
                  disabled={ocupado || imagens.length >= 20}
                  onClick={() => seletorArquivos.current.click()}
                >
                  {ocupado ? 'Aguarde...' : 'Enviar imagens'}
                </button>

                </div>

                <p>
                  Selecione várias imagens JPG, PNG ou WEBP,
                  ou realize novas capturas pela webcam.
                </p>

                <p>
                  Reposicione o objeto alguns graus entre as capturas,
                  mantendo a iluminação e a câmera estáveis.
                </p>

                <button
                  className="gerar"
                  disabled={imagens.length < 8 || ocupado}
                  onClick={processar}
                >
                  {scan.status === 'FAILED'
                    ? 'Tentar reconstrução novamente'
                    : 'Gerar modelo 3D'}
                </button>
              </section>
            )}

            <section className="painel">
              <h3>Fotografias armazenadas ({imagens.length})</h3>

              <div className="fotografias">
                {imagens.map(arquivo => (
                  <article key={arquivo}>
                    <img
                      src={`/scans/${scan.id}/imagens/${encodeURIComponent(arquivo)}`}
                      alt={arquivo}
                    />

                    <small>{arquivo}</small>

                    {!processando && (
                      <button
                        className="perigo"
                        disabled={ocupado}
                        onClick={() => excluirImagem(arquivo)}
                      >
                        Remover
                      </button>
                    )}
                  </article>
                ))}
              </div>
            </section>

            <section className="painel">
              <h3>Diagnóstico técnico</h3>

              <button
                className="secundario"
                onClick={consultarLogs}
              >
                Consultar / atualizar logs
              </button>

              {mostrarLogs && (
                <pre>{logs || 'Nenhum log disponível.'}</pre>
              )}
            </section>
          </>
        )}
      </main>

      <footer>
        3Ds-Sc4NNer · Avaliação A3 · Ciência da Computação · 2026
      </footer>
    </div>
  )
}

export default App
