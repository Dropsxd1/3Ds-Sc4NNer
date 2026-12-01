import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js'

export default function ModelViewer({ url }) {
  const container = useRef(null)
  const visualizacao = useRef(null)

  const [modo, setModo] = useState('solido')
  const [tamanhoPontos, setTamanhoPontos] = useState(4)
  const [mensagem, setMensagem] = useState('Carregando modelo...')
  const [modeloPronto, setModeloPronto] = useState(false)
  const [pontosProntos, setPontosProntos] = useState(false)
  const [erroPontos, setErroPontos] = useState('')

  useEffect(() => {
    const elemento = container.current

    let ativo = true
    let animacao

    setModo('solido')
    setModeloPronto(false)
    setPontosProntos(false)
    setErroPontos('')
    setMensagem('Carregando modelo 3D...')

    const cena = new THREE.Scene()

    const camera = new THREE.PerspectiveCamera(
      45, 1, 0.01, 1000
    )

    camera.position.set(3, 2, 3)

    const renderer = new THREE.WebGLRenderer({
      antialias: true
    })

    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, 2)
    )

    elemento.appendChild(renderer.domElement)

    const controles = new OrbitControls(
      camera,
      renderer.domElement
    )

    controles.enableDamping = true

    // Iluminação do modelo.
    cena.add(new THREE.AmbientLight(0xffffff, 2))

    const luz = new THREE.DirectionalLight(0xffffff, 3)
    luz.position.set(5, 10, 7)
    cena.add(luz)

    const luzSecundaria = new THREE.DirectionalLight(
      0xffffff, 1
    )

    luzSecundaria.position.set(-5, 3, -5)
    cena.add(luzSecundaria)

    // Grade de referência.
    const grade = new THREE.GridHelper(
      10, 20, 0x64748b, 0x334155
    )

    cena.add(grade)

    // Compatibilidade com os temas.
    function atualizarTema() {
      const claro =
        document.documentElement.dataset.theme === 'light'

      cena.background = new THREE.Color(
        claro ? '#e2e8f0' : '#101827'
      )
    }

    atualizarTema()

    const observadorTema = new MutationObserver(
      atualizarTema
    )

    observadorTema.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    })

    // Grupo com a mesma transformação para GLB e PLY.
    const grupo = new THREE.Group()
    const geometriaOriginal = new THREE.Group()

    grupo.add(geometriaOriginal)
    cena.add(grupo)

    const dados = {
      modelo: null,
      pontos: null,
      materiais: []
    }

    visualizacao.current = dados

    const materialMalha = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true
    })

    function liberarObjeto(objeto) {
      const geometrias = new Set()
      const materiais = new Set()

      objeto.traverse(item => {
        if (item.geometry) {
          geometrias.add(item.geometry)
        }

        if (item.material) {
          const lista = Array.isArray(item.material)
            ? item.material
            : [item.material]

          lista.forEach(m => materiais.add(m))
        }
      })

      geometrias.forEach(g => g.dispose())
      materiais.forEach(m => m.dispose())
    }

    // Carregar o modelo GLB.
    const loader = new GLTFLoader()

    loader.load(
      url,

      gltf => {
        if (!ativo) {
          liberarObjeto(gltf.scene)
          return
        }

        const modelo = gltf.scene

        const caixa = new THREE.Box3().setFromObject(
          modelo
        )

        const centro = caixa.getCenter(
          new THREE.Vector3()
        )

        const tamanho = caixa.getSize(
          new THREE.Vector3()
        )

        const maior = Math.max(
          tamanho.x,
          tamanho.y,
          tamanho.z
        )

        if (!Number.isFinite(maior) || maior <= 0) {
          liberarObjeto(modelo)
          setMensagem('O modelo não possui geometria válida.')
          return
        }

        dados.modelo = modelo

        // Guardar os materiais originais.
        modelo.traverse(objeto => {
          if (objeto.isMesh) {
            dados.materiais.push({
              objeto: objeto,
              original: objeto.material
            })
          }
        })

        geometriaOriginal.add(modelo)

        geometriaOriginal.position.copy(centro).negate()
        grupo.scale.setScalar(2.5 / maior)

        grade.position.y =
          -(tamanho.y / maior) * 1.25

        controles.target.set(0, 0, 0)
        controles.update()

        setModeloPronto(true)
        setMensagem('')

        // Carregar a nuvem de pontos original.
        const urlPontos = url.replace(
          /\/modelo$/, '/nuvem'
        )

        const plyLoader = new PLYLoader()

        plyLoader.load(
          urlPontos,

          geometria => {
            if (!ativo) {
              geometria.dispose()
              return
            }

            // Converter atributos Float64 para Float32.
            // O WebGL nao suporta buffers Float64.
            for (const [nome, atributo] of Object.entries(
              geometria.attributes
            )) {
              if (atributo.array instanceof Float64Array) {
                geometria.setAttribute(
                  nome,
                  new THREE.Float32BufferAttribute(
                    atributo.array,
                    atributo.itemSize,
                    atributo.normalized
                  )
                )
              }
            }

            geometria.setIndex(null)
            geometria.computeBoundingBox()
            geometria.computeBoundingSphere()

            const possuiCores =
              geometria.hasAttribute('color')

            const materialPontos =
              new THREE.PointsMaterial({
                size: 4,
                sizeAttenuation: false,
                vertexColors: possuiCores,
                color: possuiCores
                  ? 0xffffff
                  : 0x38bdf8
              })

            const pontos = new THREE.Points(
              geometria,
              materialPontos
            )

            pontos.visible = false
            pontos.frustumCulled = false

            dados.pontos = pontos

            geometriaOriginal.add(pontos)

            setPontosProntos(true)
          },

          undefined,

          () => {
            if (ativo) {
              setErroPontos(
                'Nuvem de pontos PLY indisponível.'
              )
            }
          }
        )
      },

      undefined,

      () => {
        if (ativo) {
          setMensagem(
            'Não foi possível carregar o modelo GLB.'
          )
        }
      }
    )

    dados.materialMalha = materialMalha

    function redimensionar() {
      const largura = Math.max(
        elemento.clientWidth, 1
      )

      const altura = Math.max(
        elemento.clientHeight, 1
      )

      renderer.setSize(largura, altura)

      camera.aspect = largura / altura
      camera.updateProjectionMatrix()
    }

    const observador = new ResizeObserver(
      redimensionar
    )

    observador.observe(elemento)
    redimensionar()

    function renderizar() {
      animacao = requestAnimationFrame(renderizar)

      controles.update()
      renderer.render(cena, camera)
    }

    renderizar()

    return () => {
      ativo = false

      cancelAnimationFrame(animacao)

      observador.disconnect()
      observadorTema.disconnect()

      controles.dispose()

      // Restaurar materiais antes de liberar recursos.
      dados.materiais.forEach(item => {
        item.objeto.material = item.original
      })

      liberarObjeto(cena)
      materialMalha.dispose()

      renderer.dispose()
      renderer.domElement.remove()

      visualizacao.current = null
    }

  }, [url])

  // Alternar o modo sem recriar a cena.
  useEffect(() => {
    const dados = visualizacao.current

    if (!dados?.modelo) return

    dados.modelo.visible = modo !== 'pontos'

    if (dados.pontos) {
      dados.pontos.visible = modo === 'pontos'
    }

    dados.materiais.forEach(item => {
      item.objeto.material =
        modo === 'malha'
          ? dados.materialMalha
          : item.original
    })

  }, [modo, modeloPronto, pontosProntos])

  // Ajustar o tamanho dos pontos.
  useEffect(() => {
    const pontos = visualizacao.current?.pontos

    if (pontos) {
      pontos.material.size = tamanhoPontos
    }

  }, [tamanhoPontos, pontosProntos])

  return (
    <div className="visualizador-completo">

      <div className="barra-visualizador">

        <div className="modos-visualizacao">

          <button
            className={modo === 'solido' ? 'modo-ativo' : ''}
            disabled={!modeloPronto}
            aria-pressed={modo === 'solido'}
            onClick={() => setModo('solido')}
          >
            <svg viewBox="0 0 24 24">
              <path
                d="M12 2 22 7 12 12 2 7Z"
                fill="currentColor"
              />
              <path
                d="M2 9 11 14 11 22 2 17Z"
                fill="currentColor"
                opacity=".65"
              />
              <path
                d="M13 14 22 9 22 17 13 22Z"
                fill="currentColor"
                opacity=".85"
              />
            </svg>
            Sólido
          </button>

          <button
            className={modo === 'malha' ? 'modo-ativo' : ''}
            disabled={!modeloPronto}
            aria-pressed={modo === 'malha'}
            onClick={() => setModo('malha')}
          >
            <svg viewBox="0 0 24 24">
              <path
                d="M12 2 22 7 22 17 12 22 2 17 2 7Z
                   M2 7 12 12 22 7
                   M12 12V22
                   M12 2 12 12
                   M2 17 12 12 22 17"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
              />
            </svg>
            Malha
          </button>

          <button
            className={modo === 'pontos' ? 'modo-ativo' : ''}
            disabled={!pontosProntos}
            aria-pressed={modo === 'pontos'}
            onClick={() => setModo('pontos')}
            title={erroPontos || 'Nuvem de pontos original'}
          >
            <svg viewBox="0 0 24 24">
              {[
                [12, 3],
                [4, 7],
                [20, 7],
                [12, 11],
                [4, 15],
                [20, 15],
                [12, 21],
                [8, 17],
                [16, 17]
              ].map(([x, y], i) => (
                <circle
                  key={i}
                  cx={x}
                  cy={y}
                  r="1.6"
                  fill="currentColor"
                />
              ))}
            </svg>
            Pontos
          </button>

        </div>

        {modo === 'pontos' && (
          <div className="controle-pontos">
            <label htmlFor="tamanho-pontos">
              Tamanho dos pontos
            </label>

            <input
              id="tamanho-pontos"
              type="range"
              min="1"
              max="12"
              step="1"
              value={tamanhoPontos}
              onChange={e =>
                setTamanhoPontos(Number(e.target.value))
              }
            />

            <span>{tamanhoPontos}px</span>
          </div>
        )}

      </div>

      <div className="viewer">

        <div
          ref={container}
          className="viewer-canvas"
        />

        {mensagem && (
          <div className="viewer-mensagem">
            {mensagem}
          </div>
        )}

        <div className="viewer-modo">
          {modo === 'solido' && 'Modelo sólido'}
          {modo === 'malha' && 'Malha triangular'}
          {modo === 'pontos' && 'Nuvem de pontos'}
        </div>

        <div className="viewer-ajuda">
          Mouse esquerdo: girar · Scroll: zoom · Direito: mover
        </div>

      </div>

      <p className="descricao-visualizador">

        {modo === 'solido' &&
          'Modelo tridimensional final com superfícies e cores.'}

        {modo === 'malha' &&
          'Estrutura triangular da malha gerada pelo Open3D.'}

        {modo === 'pontos' &&
          'Nuvem de pontos esparsa original reconstruída pelo COLMAP.'}

      </p>

      {erroPontos && (
        <p className="descricao-visualizador">
          {erroPontos}
        </p>
      )}

    </div>
  )
}
