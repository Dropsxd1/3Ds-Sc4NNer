import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export default function ModelViewer({ url }) {
  const container = useRef(null)
  const [mensagem, setMensagem] = useState('Carregando modelo 3D...')

  useEffect(() => {
    const elemento = container.current

    let ativo = true
    let animacao
    let modelo

    setMensagem('Carregando modelo 3D...')

    const cena = new THREE.Scene()
    function atualizarTema() {
      const claro =
        document.documentElement.dataset.theme === 'light'

      cena.background = new THREE.Color(
        claro ? '#e2e8f0' : '#101827'
      )
    }

    atualizarTema()

    const observadorTema = new MutationObserver(atualizarTema)

    observadorTema.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    })

    const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000)
    camera.position.set(3, 2, 3)

    const renderer = new THREE.WebGLRenderer({
      antialias: true
    })

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    elemento.appendChild(renderer.domElement)

    const controles = new OrbitControls(camera, renderer.domElement)
    controles.enableDamping = true

    cena.add(new THREE.AmbientLight(0xffffff, 2))

    const luz = new THREE.DirectionalLight(0xffffff, 3)
    luz.position.set(5, 10, 7)
    cena.add(luz)

    const luzSecundaria = new THREE.DirectionalLight(0xffffff, 1)
    luzSecundaria.position.set(-5, 3, -5)
    cena.add(luzSecundaria)

    const grade = new THREE.GridHelper(10, 20, 0x64748b, 0x334155)
    cena.add(grade)

    const loader = new GLTFLoader()

    loader.load(
      url,
      (gltf) => {
        if (!ativo) return

        modelo = gltf.scene

        const caixa = new THREE.Box3().setFromObject(modelo)
        const centro = caixa.getCenter(new THREE.Vector3())
        const tamanho = caixa.getSize(new THREE.Vector3())

        const maior = Math.max(tamanho.x, tamanho.y, tamanho.z)

        if (!Number.isFinite(maior) || maior <= 0) {
          setMensagem('O modelo não possui geometria válida.')
          return
        }

        modelo.position.sub(centro)

        const grupo = new THREE.Group()
        grupo.add(modelo)
        grupo.scale.setScalar(2.5 / maior)

        cena.add(grupo)

        grade.position.y = -(tamanho.y / maior) * 1.25

        controles.target.set(0, 0, 0)
        controles.update()

        setMensagem('')
      },
      undefined,
      () => {
        if (ativo) {
          setMensagem('Não foi possível carregar o modelo GLB.')
        }
      }
    )

    function redimensionar() {
      const largura = Math.max(elemento.clientWidth, 1)
      const altura = Math.max(elemento.clientHeight, 1)

      renderer.setSize(largura, altura)

      camera.aspect = largura / altura
      camera.updateProjectionMatrix()
    }

    const observador = new ResizeObserver(redimensionar)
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

      cena.traverse((objeto) => {
        if (objeto.geometry) objeto.geometry.dispose()

        if (objeto.material) {
          const materiais = Array.isArray(objeto.material)
            ? objeto.material
            : [objeto.material]

          materiais.forEach((material) => material.dispose())
        }
      })

      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [url])

  return (
    <div className="viewer">
      <div ref={container} className="viewer-canvas" />

      {mensagem && (
        <div className="viewer-mensagem">{mensagem}</div>
      )}

      <div className="viewer-ajuda">
        Mouse esquerdo: girar · Scroll: zoom · Direito: mover
      </div>
    </div>
  )
}
