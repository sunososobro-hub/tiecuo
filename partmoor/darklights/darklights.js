/* partmoor darklights | MIT | https://github.com/sunososobro-hub/partmoor | do not edit, see VERSION */
export function skipDarkLights(TSL,lights){let done=0;for(const light of lights){const Own=light?.prototype?._lightNode,its=Own?.prototype;if(typeof light?.registerNode!=='function'||typeof its?.setup!=='function'||typeof its.getLightVector!=='function'||Own.skipsDark)continue;light.registerNode(class extends Own{static get type(){return Own.type;}
static get skipsDark(){return true;}
setup(builder){const{light:lamp,cutoffDistanceNode:reach}=this,colour=this.baseColorNode||this.colorNode;if(lamp.castShadow||lamp.map||!reach||!colour)return super.setup(builder);const way=this.getLightVector(builder).toVar(),burns=TSL.vec3(colour).notEqual(TSL.vec3(0)).any();TSL.If(burns.and(reach.lessThanEqual(0).or(way.dot(way).lessThan(reach.mul(reach)))),()=>{super.setup(builder);});}});done++;}
return done;}
