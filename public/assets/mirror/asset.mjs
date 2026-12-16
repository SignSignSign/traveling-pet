import {orientation} from './orientation.mjs';
export {orientation};
import {openAsset} from './loader.mjs';
// Runtime bundled into every asset.mjs. The application supplies its installed THREE.
// Compressed resources are relative files; serve this entire directory over HTTP(S).
export const metadata = Object.freeze({orientation,"schema":"asset-web-module/1","itemId":"01-L1-0245","name":"全身镜(落地) / Timber framed floor mirror","defaultState":"standing","sourceUpAxis":"Z","units":"metres","geometryEncoding":"float32-le-base64","textureEncoding":"lossless-png","profile":"STATE","unifiedMaterials":{"8179a283ecbbc8ed2736e5a75b109bc48da6cb2e15bd2eba1dc402250ad6dd1e":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"6774dfb01a66ad07a6688f8ecbe9c8243280d9aa68d4370de832d73285c20d6a":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"81d02a39293d8643d6ed73ac5133374f277ef5cdf297304085e3d8fb46d64d9c":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"499030e1fd71872451ce24198d98a434ba39902689ee13e370718b5d0aaa7aad":{"finish_id":"rubber.charcoal","family":"rubber","recipe_version":"1.0.0","canonical_material_id":"rubber.charcoal","canonical_recipe_sha256":"4f8910e5a119cc7d9adeb2301536ff2c4bcd51cf6d894d2371425545599e5c8b","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"454178c196c6f22125e7b0df72549a3a49c431e59d63719aba8350c6a66127d5":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"7378c0ebaafad6bd56be8df168a9601d16829b8e8578f10ec17645c8fe52de37":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"dbbdfcf091b916f3ed65eb5d464be8b335733a846cdc3e290f6c08db915bb412":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"3651fd59778f90a0d291e0beda0b06d9e52b02a4926fa6ddccbdc3d7eb7c8b2a":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"07fdc2ce0523acbb2e16efa1afd16fa98d2f40d800d00b2d83b0c1e8d992ec3b":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"8881b739d00f319e568c621d344a6ad527016053aa52684ba7c61761b3fd0cf3":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"17c46eade66c4c595b14f0880222a5cb303d2dab9762037e077a137ee0866e49":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"8476d2a05f5f66d14e8411777adf3e2d55665b41b66ea4c4154acf5a89bb38ca":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"b4134a68df427b7e663fa3d694af6a2a6e7f3ba1492f8906b498f9bbacd88466":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"d721c2733d23fcff1ae9240720a2f17733369193244fd1f985af89003aa2f035":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"45538454b87d4a44e9f22e1df6515a92a29df2d45fbc040b613aa8facfa97479":{"finish_id":"appearance.opaque.dark","family":"appearance","recipe_version":"1.0.0","canonical_material_id":"appearance.opaque.dark","canonical_recipe_sha256":"385bfc687c29df4b6776bf228df7256a5775d985833cf590b0059cb86ecca122","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"766955efe23d6695b0463e7852247169eb2615ee6dfc8d4a8b2da55005ec9aaa":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"624514c53a9c7344acd7e64d84b73d0b5156c49cfda23913bfe57a18b0f458bf":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"c987fb2bff0b61ccf7fdd269b56beca176a028af57edc5cea35e11e8e3edf84c":{"finish_id":"mirror.silver.polished","family":"mirror","recipe_version":"1.0.0","canonical_material_id":"mirror.silver.polished","canonical_recipe_sha256":"5d808ab18672d02019b8f323b36a9b2e8d17791be35c6d93a24b016fd7e126cf","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"7265bd713f14a738fa401a882165c538e92ff8d1eb9aa90efffd63a55037737a":{"finish_id":"wood.generic.warm_brown","family":"wood","recipe_version":"1.0.0","canonical_material_id":"wood.generic.warm_brown","canonical_recipe_sha256":"96fb8f1dab5fd8c8cab32c21ac8e1eee4685fd6b6b7776e04fd390ccc01890ad","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"6384c911aa9b145453233cdd559232df57753c4151f09a6a755c80db67e37676":{"finish_id":"wood.generic.warm_brown","family":"wood","recipe_version":"1.0.0","canonical_material_id":"wood.generic.warm_brown","canonical_recipe_sha256":"96fb8f1dab5fd8c8cab32c21ac8e1eee4685fd6b6b7776e04fd390ccc01890ad","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"df865d88761f90fd77b98ec1dbd20f468d5a95c3ff2e5eb8874ed7616e83a623":{"finish_id":"wood.generic.warm_brown","family":"wood","recipe_version":"1.0.0","canonical_material_id":"wood.generic.warm_brown","canonical_recipe_sha256":"96fb8f1dab5fd8c8cab32c21ac8e1eee4685fd6b6b7776e04fd390ccc01890ad","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"7336b9988d8735461fa0c78131eb1459d55f6e4487a51dee3c28d41f3a076515":{"finish_id":"wood.generic.warm_brown","family":"wood","recipe_version":"1.0.0","canonical_material_id":"wood.generic.warm_brown","canonical_recipe_sha256":"96fb8f1dab5fd8c8cab32c21ac8e1eee4685fd6b6b7776e04fd390ccc01890ad","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"8cd9d5c4e9f17ae9b44cfe6532bbc2967b19b44e02f2c595ea18d8f4af7e9f5d":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"ad22a7a98f9cfc82ef96ef05ed7bd289938b759e44bfdcd5a6872b9a532ed854":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"00b29ecc09ab563ed1b3dcd8c13e682942ff721e38d5bed4e97a5d550fbb8268":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"9f1d8ba79de0810c1dbbd0389ace57226cd7892b4ca98620ca420fb12c5036f1":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"44569848c2b1d50d14091faf81f991306a87118587cab9ce623daa3ca3662f68":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"ad3c8a95d2118ff340b9769d0ed098a7e1cccb52ab85f58130c3781fc7df4ed2":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"de2fa4a52563d486e1667dde4989fbcf22fa7b67b8b392e1d96d808338914abb":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"1df36f6fe48cc5a55bdb769789060b8e529d009a3291d8f8017dbc9511eee520":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"d5a96df6564d511cfaec6c8a58e2b574dc5fc5b4f53fcf3cd5b18b0c42ccda3e":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"f734428109a11d68c6a1f6f90981cb9e4040088a0cbd53f752e8998f55635616":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"3556015a47fa513e08d2658ac6ba302fa8f69c4d4d4480640d3732a9fb0d24fa":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"758cd1fcc311a8a1645e892727530209aaed492c47ce22bdca3c20a089558f85":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"aadce69a1c67ad2949f5ca1aacc73a15537e5a61a027e11a96009a02fafde629":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"fec55984d458ee4ca8aade28c011d72b1368e41615bf8fb1f8195efac4a3ecb1":{"finish_id":"appearance.opaque.dark","family":"appearance","recipe_version":"1.0.0","canonical_material_id":"appearance.opaque.dark","canonical_recipe_sha256":"385bfc687c29df4b6776bf228df7256a5775d985833cf590b0059cb86ecca122","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"252a247dddedf46cebdd5c621aaf840beef55e4cdb88fde90bb3d73ab2337228":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"46753c083a194dad1dcbae5d8e9b471ceda7bd387142d470dc34415fb619aa73":{"finish_id":"metal.powder.charcoal","family":"coated_metal","recipe_version":"1.0.0","canonical_material_id":"metal.powder.charcoal","canonical_recipe_sha256":"be0c6017e8cfa2975c10a31ea2e8928fa19b30d2534145781eac049ae74aeacd","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"ef09b31ac34517a76e522e4e81c0462c57bae6cc36dcb4a015b211f2ba1edd4a":{"finish_id":"wood.generic.warm_brown","family":"wood","recipe_version":"1.0.0","canonical_material_id":"wood.generic.warm_brown","canonical_recipe_sha256":"96fb8f1dab5fd8c8cab32c21ac8e1eee4685fd6b6b7776e04fd390ccc01890ad","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"b907593adb7ed32a010bfa07d1611b4415ad1a1c939e14634c76f41fa49a460e":{"finish_id":"wood.generic.warm_brown","family":"wood","recipe_version":"1.0.0","canonical_material_id":"wood.generic.warm_brown","canonical_recipe_sha256":"96fb8f1dab5fd8c8cab32c21ac8e1eee4685fd6b6b7776e04fd390ccc01890ad","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"99efffe38b9fc711a1dae0b8422b0c821ddfdf7e7878809ad7cdc9dd4bd4c09c":{"finish_id":"wood.generic.warm_brown","family":"wood","recipe_version":"1.0.0","canonical_material_id":"wood.generic.warm_brown","canonical_recipe_sha256":"96fb8f1dab5fd8c8cab32c21ac8e1eee4685fd6b6b7776e04fd390ccc01890ad","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."},"f04623c32d3f0e0bdf9b25a704f92740bd18031142e26cc18d5fc69b15940b12":{"finish_id":"wood.generic.warm_brown","family":"wood","recipe_version":"1.0.0","canonical_material_id":"wood.generic.warm_brown","canonical_recipe_sha256":"96fb8f1dab5fd8c8cab32c21ac8e1eee4685fd6b6b7776e04fd390ccc01890ad","mode":"standard","material_source":"Actual final saved native shader; freshly baked PBR channels."}},"styleV2":{"revision":"deadline-v2-8396782ee93c5f0c9d39","registry":{"path":null,"sha256":"582294d1c7661b6b0fb606408ee1b3ecb5dad3931fe52848d9e305fcccd8bc29"},"mappingSha256":"3a96bdc281f8c5824bdc3ff0dc913e7eb1b23b57abeb64dca650c6e8843669b8","mode":"standard","sourceStateBlendSha256":{"standing":"df242c0926bfd1ac91e3880a564517dab597c06858ddb523b0a7beb4562ac4d4","folded":"516d4833ae0b3cd041923de4743da4f54cf82c062127a14f76af2fa1984ee0ae"}},"limitations":["Saved states exposed in Web; public parametric generation remains in source/build.py.","Final native PBR channels are finite-resolution UV textures; Cycles and three.js lighting are not pixel-identical.","The native shared library is hash-bound at the registry workspace path."]});
export const availableStates = Object.freeze(["standing","folded"]);

export async function createAsset(THREE, options = {}) {
  if (!THREE?.Group || !THREE?.BufferGeometry || !THREE?.MeshPhysicalMaterial)
    throw new TypeError('Pass the three.js namespace to createAsset(THREE, options)');
  const requested = options.state ?? metadata.defaultState;
  const session = await openAsset(THREE, new URL('./', import.meta.url), options);
  const DATA = session.data;
  try {
  if (!DATA.states[requested]) throw new RangeError(`Unknown asset state: ${requested}`);
  const geometries = session.geometries, materials = new Map(), textures = session.textures;
  const floats = session.array;
  const root = new THREE.Group();
  root.name = metadata.name;
  root.userData.asset = metadata;
  root.userData.availableStates = [...availableStates];
  if ((options.upAxis ?? 'Y') === 'Y') root.rotation.x = -Math.PI / 2;
  else if (options.upAxis !== 'Z') throw new RangeError('upAxis must be Y or Z');
  const loadTexture = options.loadTexture ?? ((uri) => new THREE.TextureLoader().loadAsync(uri));
  async function texture(id, color) {
    const key = `${id}:${color}`;
    if (!textures.has(key)) textures.set(key, (async () => {
      const t = await session.loadTexture(session.uri(id), loadTexture);
      t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.flipY = true; // native Blender UVs, unlike the glTF convention
      t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
      // Continuous coverage proof bounds the exact level-zero bilinear footprint.
      t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      return t;
    })());
    return textures.get(key);
  }
  async function material(id) {
    if(id===null)return null;
    if (!materials.has(id)) materials.set(id, (async () => {
      const d = DATA.materials[id], p = d.properties;
      const m = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(...p.color), metalness: p.metalness,
        roughness: p.roughness, opacity: p.opacity, transparent: p.transparent,
        ior: p.ior, transmission: p.transmission, clearcoat: p.clearcoat,
        clearcoatRoughness: p.clearcoatRoughness,
        emissive: new THREE.Color(...p.emissive), emissiveIntensity: p.emissiveIntensity,
        specularIntensity: p.specularIntensity, specularColor: new THREE.Color(...p.specularColor),
        sheen: p.sheen ?? 0, sheenColor: new THREE.Color(...(p.sheenColor ?? [1,1,1])),
        sheenRoughness: p.sheenRoughness ?? .5,
        anisotropy: p.anisotropy ?? 0, anisotropyRotation: p.anisotropyRotation ?? 0,
        side: THREE.DoubleSide,
        vertexColors: Boolean(d.vertexColor),
      });
      m.name = d.name; m.userData.blenderMaterial = d.name;
      Object.assign(m.userData, DATA.metadata.unifiedMaterials[id]);
      if (d.vertexColor) m.userData.vertexColorContract = d.vertexColor;
      if (d.vertexColor?.emission_vertex_multiplier) {
        // Three's ordinary vertex color path affects diffuse/alpha only.
        // The native source feeds the same interpolated RGB to emission too.
        m.onBeforeCompile = shader => {
          const token = '#include <emissivemap_fragment>';
          if (shader.fragmentShader.split(token).length !== 2) throw new Error('Unsupported Three emission shader boundary');
          shader.fragmentShader = shader.fragmentShader.replace(token, token + '\n#if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)\n totalEmissiveRadiance *= vColor.rgb;\n#endif\n');
        };
        m.customProgramCacheKey = () => 'native-vertex-rgb-emission-v1';
      }
      for (const [prop, tex] of Object.entries(d.maps))
        m[prop] = await texture(tex, prop === 'map' || prop === 'emissiveMap' || prop === 'specularColorMap');
      return m;
    })());
    return materials.get(id);
  }
  function geometry(id) {
    if (!geometries.has(id)) {
      const d = DATA.geometries[id], g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(floats(d.position), 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(floats(d.normal), 3));
      if (d.color) g.setAttribute('color', new THREE.Float32BufferAttribute(floats(d.color), 4));
      const uv = floats(d.uv);
      if (uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      if (d.index) g.setIndex(new THREE.BufferAttribute(floats(d.index), 1));
      for (const [start, count, slot] of d.groups) g.addGroup(start, count, slot);
      g.computeBoundingBox(); g.computeBoundingSphere();
      geometries.set(id, g);
    }
    return geometries.get(id);
  }
  // States are actual saved Blender scenes. Swapping states does not pretend that
  // arbitrary procedural Python parameters are available as JavaScript parameters.
  const stateGroups = new Map();
  const building = new Map();
  let disposed = false;
  async function buildState(name) {
    if (disposed) throw new Error('Asset has been disposed');
    if (stateGroups.has(name)) return;
    await session.prepare(name);
    const state = DATA.states[name];
    await Promise.all([...new Set(state.nodes.flatMap(n => n.materials || []).filter(id => id !== null))].map(material));
    const container = new THREE.Group(); container.name = `state:${name}`;
    const nodes = new Map();
    for (const d of state.nodes) {
      const o = d.geometry
        ? new THREE.Mesh(geometry(d.geometry), await Promise.all(d.materials.map(material)))
        : new THREE.Group();
      o.name = d.name; o.visible = d.visible;
      o.matrix.fromArray(d.matrix); o.matrix.decompose(o.position, o.quaternion, o.scale);
      o.matrixAutoUpdate = false;
      o.userData = {...d.properties, blenderType: d.type, assetNode: d.name};
      o.castShadow = true; o.receiveShadow = true; nodes.set(d.name, o);
    }
    for (const d of state.nodes) (nodes.get(d.parent) ?? container).add(nodes.get(d.name));
    container.visible = name === requested;
    root.add(container); stateGroups.set(name, container);
  }
  async function prepareState(name) {
    if (disposed) throw new Error('Asset has been disposed');
    if (!DATA.states[name]) throw new RangeError(`Unknown asset state: ${name}`);
    if (!building.has(name)) building.set(name, buildState(name).catch(e => {building.delete(name);throw e;}));
    await building.get(name);
    return root;
  }
  for (const name of (options.states === 'lazy' ? [requested] : availableStates)) await prepareState(name);
  root.prepareState = prepareState;
  let switchRequest = 0;
  root.setState = (name) => {
    if (disposed) throw new Error('Asset has been disposed');
    const token = ++switchRequest;
    if (!stateGroups.has(name) && DATA.states[name]) return prepareState(name).then(() => token === switchRequest ? root.setState(name) : root);
    if (!stateGroups.has(name)) throw new RangeError(`Unknown asset state: ${name}`);
    for (const [state, group] of stateGroups) group.visible = state === name;
    root.userData.state = name;
    return root;
  };
  root.getStateObject = (name) => stateGroups.get(root.userData.state).getObjectByName(name);
  root.dispose = async () => {
    if (disposed) return; disposed = true;
    await Promise.allSettled(building.values());
    for (const m of materials.values()) (await m).dispose();
    await session.release();
  };
  root.setState(requested); root.updateMatrixWorld(true);
  return root;
  } catch (error) { await session.release(); throw error; }
}

export default createAsset;
