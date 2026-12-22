import * as T from 'three'

// Use the rendered scene's depth buffer to soften distant tools. The plate
// and nearby hand stay in focus as the orbit camera moves toward them.
export function lens(renderer) {
  const target = new T.WebGLRenderTarget(1, 1, {
    samples: 4,
    depthTexture: new T.DepthTexture(1, 1),
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  const plane = new T.PlaneGeometry(2, 2)
  const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const uniforms = {
    image: { value: target.texture },
    depth: { value: target.depthTexture },
    focal: { value: 0 },
    nearPlane: { value: 0 },
    farPlane: { value: 0 },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 coord;
      void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader: `
      varying vec2 coord;
      uniform sampler2D image;
      uniform sampler2D depth;
      uniform float focal;
      uniform float nearPlane;
      uniform float farPlane;
      void main(){
        float d=texture2D(depth,coord).x;
        float dist=nearPlane*farPlane/(farPlane-d*(farPlane-nearPlane));
        float blur=2.0*smoothstep(65.,195.,dist-focal);
        vec3 rgb=textureLod(image,coord,blur).rgb;
        float rad=length(coord-.5);
        float grain=fract(sin(dot(gl_FragCoord.xy,vec2(43.42,3.92)))*10463.1)-.5;
        gl_FragColor=vec4(rgb*(1.-.18*rad*rad)+grain*.009,1.);
        #include <colorspace_fragment>
      }
    `,
  })
  const screen = new T.Mesh(plane, material)
  return {
    draw(scene, camera, focus) {
      uniforms.focal.value = camera.position.distanceTo(focus)
      uniforms.nearPlane.value = camera.near
      uniforms.farPlane.value = camera.far
      target.setSize(renderer.domElement.width, renderer.domElement.height)
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
      renderer.render(screen, flat)
    },
    dispose() {
      target.dispose()
      plane.dispose()
      material.dispose()
    },
  }
}
