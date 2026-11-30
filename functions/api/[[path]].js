const STATE_ID = 1;
const SESSION_DAYS = 7;

const DEFAULT_STATE = {
  empresa: {
    nome: 'Metalúrgica e Serralheria Universal',
    razaoSocial: 'Serralheria Universal R. do Vale Pedrosa & Cia LTDA',
    cnpj: '09.360.662/0001-47',
    telefone: '(65) 3684-4696',
    whatsapp: '556536844696',
    endereco: 'Av. Sen. Filinto Müller, 3223 - Jardim Paula II, Várzea Grande - MT, 78135-181',
    logoUrl: '/universal-logo.png',
    validade: 15,
    freteVG: 0,
    freteCuiaba: 100,
    medidaPortao: '3,10 x 2,10 m',
    medidaPorta: '0,80 x 2,10 m',
    adicionalPortaoSocial: '',
    adicionalFechaduraTetra: '',
    ga4Id: '',
    metaPixelId: '',
    blackFridayPaginaAtiva: false,
    natalPaginaAtiva: false,
    natalEncerramento: '',
    natalContadorAtivo: true,
    natalEncerrarAutomaticamente: false,
    blackFridayEncerramento: '2026-11-21T11:00',
    blackFridayContadorAtivo: true,
    blackFridayEncerrarAutomaticamente: true
  },
  clientes: [],
  vendedores: [],
  produtores: [],
  produtos: [],
  estoqueMateriais: [],
  movimentosEstoque: [],
  orcamentos: [],
  pedidos: [],
  auditoria: []
};

// O painel atual é restrito ao catálogo. Os perfis antigos continuam aceitos
// para preservar os usuários do D1, mas passam a operar como Cadastrador.
const ROLE_COLLECTIONS = {
  administrador: ['empresa','produtos'],
  cadastrador: ['produtos'],
  gerente: ['produtos'],
  vendedor: ['produtos'],
  conferencia: ['produtos'],
  entrega: ['produtos']
};

const ROLE_READ_COLLECTIONS = {
  administrador: ['empresa','produtos'],
  cadastrador: ['empresa','produtos'],
  gerente: ['empresa','produtos'],
  vendedor: ['empresa','produtos'],
  conferencia: ['empresa','produtos'],
  entrega: ['empresa','produtos']
};

const json = (data, status=200, extra={}) => new Response(JSON.stringify(data), {
  status,
  headers: {'content-type':'application/json; charset=utf-8','cache-control':'no-store',...extra}
});

function nowISO(){ return new Date().toISOString(); }
function clone(v){ return JSON.parse(JSON.stringify(v)); }
function safeParse(s, fallback){ try{return JSON.parse(s)}catch{return fallback} }
function normalizeEmail(v=''){ return String(v).trim().toLowerCase(); }
function id(prefix='id'){ return `${prefix}_${Date.now().toString(36)}_${crypto.randomUUID().slice(0,8)}`; }
function panelRole(role){ return role==='administrador'?'administrador':'cadastrador'; }
function optionalMoney(value){
  if(value==null||value==='') return '';
  const number=Number(value);
  return Number.isFinite(number)&&number>0?Math.round(number*100)/100:'';
}
// Horário de Mato Grosso (UTC-04:00). A data padrão vale também para o D1 antigo.
function normalizeBFDeadline(value){
  const fallback='2026-11-21T11:00';
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return fallback;
  const ms=Date.parse(value+'-04:00');
  return Number.isFinite(ms)&&new Date(ms-4*3600000).toISOString().slice(0,16)===value?value:fallback;
}
function blackFridayStatus(company={},now=Date.now()){
  const prazo=normalizeBFDeadline(company.blackFridayEncerramento);
  const deadline=Date.parse(prazo+'-04:00');
  const automatico=company.blackFridayEncerrarAutomaticamente!==false;
  const manual=company.blackFridayPaginaAtiva!==false;
  return {ativa:false,contadorAtivo:company.blackFridayContadorAtivo!==false,
    encerramentoAutomatico:automatico,encerramento:new Date(deadline).toISOString(),
    horarioServidor:new Date(now).toISOString(),motivo:'encerrada'};
}
function normalizeNatalDeadline(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return '';
  const ms=Date.parse(value+'-04:00');
  return Number.isFinite(ms)&&new Date(ms-4*3600000).toISOString().slice(0,16)===value?value:'';
}
function natalStatus(company={},now=Date.now()){
  const prazo=normalizeNatalDeadline(company.natalEncerramento);
  const deadline=prazo?Date.parse(prazo+'-04:00'):NaN;
  const automatico=company.natalEncerrarAutomaticamente===true;
  const manual=company.natalPaginaAtiva===true;
  return {ativa:manual&&(!automatico||(Number.isFinite(deadline)&&now<deadline)),contadorAtivo:company.natalContadorAtivo!==false,
    encerramentoAutomatico:automatico,encerramento:prazo?new Date(deadline).toISOString():null,
    horarioServidor:new Date(now).toISOString(),motivo:!manual?'manual':automatico&&(!prazo||now>=deadline)?'prazo':null};
}
const DEFAULT_CATEGORIES=[{nome:'Portão',rotulo:'Portões',prefixo:'POR'},{nome:'Porta',rotulo:'Portas',prefixo:'PTA'},{nome:'Lixeira',rotulo:'Lixeiras',prefixo:'LIX'}];
const categoryKey=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
function normalizeCategories(input){
  const result=clone(DEFAULT_CATEGORIES);
  for(const item of Array.isArray(input)?input.slice(0,100):[]){
    const nome=String(item?.nome||'').trim(),rotulo=String(item?.rotulo||'').trim();
    if(!nome||!rotulo||nome.length>60||rotulo.length>60||! /^[\p{L}\p{N}][\p{L}\p{N} .&()\/-]*$/u.test(nome)||! /^[\p{L}\p{N}][\p{L}\p{N} .&()\/-]*$/u.test(rotulo))continue;
    const existing=result.find(c=>categoryKey(c.nome)===categoryKey(nome));
    if(existing){if(existing.nome===nome)existing.rotulo=rotulo;continue;}
    result.push({nome,rotulo,prefixo:'CAT'});
  }
  return result;
}
function normalizeCompany(company={}){
  return {
    ...company,
    categorias:normalizeCategories(company.categorias),
    adicionalPortaoSocial:optionalMoney(company.adicionalPortaoSocial),
    adicionalFechaduraTetra:optionalMoney(company.adicionalFechaduraTetra),
    blackFridayPaginaAtiva:false,
    natalPaginaAtiva:company.natalPaginaAtiva===true,
    natalEncerramento:normalizeNatalDeadline(company.natalEncerramento),
    natalContadorAtivo:company.natalContadorAtivo!==false,
    natalEncerrarAutomaticamente:company.natalEncerrarAutomaticamente===true,
    blackFridayEncerramento:normalizeBFDeadline(company.blackFridayEncerramento),
    blackFridayContadorAtivo:company.blackFridayContadorAtivo!==false,
    blackFridayEncerrarAutomaticamente:company.blackFridayEncerrarAutomaticamente!==false
  };
}
function normalizeProduct(product={},index=0,categories=DEFAULT_CATEGORIES){
  const category=categories.some(c=>c.nome===product.categoria)?product.categoria:'Portão';
  const promotion=Boolean(product.promocaoAtiva);
  const hasSocialGate=category==='Portão'&&product.temPortaoSocial===true;
  const allowsSocialGate=category==='Portão'&&!hasSocialGate&&product.permiteAdicionarPortaoSocial===true;
  const lockType=['normal','tetra'].includes(product.tipoFechadura)?product.tipoFechadura:'';
  return {
    ...product,
    categoria:category,
    codigo:String(product.codigo||'').trim(),
    descricaoPublica:String(product.descricaoPublica||product.descricao||'').trim(),
    preco:product.preco==null||product.preco===''?'':Number(product.preco)||0,
    blackFridayAtiva:product.blackFridayAtiva===true,
    natalAtiva:product.natalAtiva===true,
    precoNatal:optionalMoney(product.precoNatal),
    precoBlackFriday:optionalMoney(product.precoBlackFriday),
    promocaoAtiva:promotion,
    precoPromocional:product.precoPromocional==null||product.precoPromocional===''?'':Number(product.precoPromocional)||0,
    freteGratisCuiaba:Boolean(promotion&&product.freteGratisCuiaba),
    temPortaoSocial:hasSocialGate,
    permiteAdicionarPortaoSocial:allowsSocialGate,
    tipoFechadura:(category==='Porta'||hasSocialGate)?lockType:'',
    siteAtivo:product.siteAtivo!==false,
    ordem:Number(product.ordem)||index+1
  };
}
function allocateProductCodes(products,previousProducts=[],categories=DEFAULT_CATEGORIES){
  const prefixes=new Map(categories.map(c=>[c.nome,c.prefixo]));
  const previousById=new Map(previousProducts.map(product=>[product.id,product]));
  const counters={POR:0,PTA:0,LIX:0,CAT:0};
  for(const product of previousProducts){
    const match=String(product.codigo||'').match(/^(POR|PTA|LIX|CAT)-(\d+)$/i);
    if(match)counters[match[1].toUpperCase()]=Math.max(counters[match[1].toUpperCase()],Number(match[2])||0);
  }
  return products.map(product=>{
    const previous=previousById.get(product.id);
    if(previous?.codigo)return {...product,categoria:previous.categoria||product.categoria,codigo:previous.codigo};
    const prefix=prefixes.get(product.categoria)||'CAT';
    counters[prefix]+=1;
    return {...product,codigo:`${prefix}-${String(counters[prefix]).padStart(4,'0')}`};
  });
}

function storageConfig(context){
  const baseUrl=String(context.env.SUPABASE_URL||'').trim().replace(/\/+$/,'');
  const secretKey=String(context.env.SUPABASE_SECRET_KEY||'').trim();
  const publicBucket=String(context.env.SUPABASE_PUBLIC_BUCKET||'universal-produtos').trim();
  const privateBucket=String(context.env.SUPABASE_PRIVATE_BUCKET||'universal-anexos').trim();
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(baseUrl) || !secretKey || !publicBucket || !privateBucket) return null;
  return {baseUrl,secretKey,publicBucket,privateBucket};
}
function storageHeaders(secretKey, extra={}){
  const headers=new Headers({'apikey':secretKey,...extra});
  // As chaves service_role antigas são JWTs. As novas sb_secret_* devem ficar apenas em apikey.
  if(secretKey.split('.').length===3) headers.set('authorization',`Bearer ${secretKey}`);
  return headers;
}
function objectPath(key){ return String(key).split('/').map(encodeURIComponent).join('/'); }
function bucketForScope(config,scope){ return scope==='public'?config.publicBucket:config.privateBucket; }
function storageObjectUrl(config,bucket,key,isPublic=false){
  return `${config.baseUrl}/storage/v1/object/${isPublic?'public/':''}${encodeURIComponent(bucket)}/${objectPath(key)}`;
}

// Fotos públicas são arquivos estáticos publicados pelo Pages a partir do GitHub.
const PHOTO_REPO='universalvgsite/site-serrelhaeria-universal';
const PHOTO_BRANCH='main';
const PHOTO_DIR='fotos-produtos';
const PHOTO_MAX_BYTES=600*1024;
const SAFE_PHOTO_KEY=/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,180}\.(?:jpe?g|png|webp)$/i;
const PHOTO_TYPES=['image/jpeg','image/png','image/webp'];
function photoType(bytes){
  if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
  if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return 'image/png';
  if(bytes.length>=12&&[82,73,70,70].every((v,i)=>bytes[i]===v)&&[87,69,66,80].every((v,i)=>bytes[i+8]===v))return 'image/webp';
  return '';
}
function photoBase64(bytes){
  if(typeof bytes.toBase64==='function')return bytes.toBase64();
  // Tamanho múltiplo de 3: evita padding no meio da string.
  let out='';for(let i=0;i<bytes.length;i+=24576)out+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)));
  return out;
}
// Upload novo: a conversão Base64 é feita no navegador, evitando estourar
// o orçamento de CPU do Cloudflare Pages Free (10 ms por invocação).
// O servidor valida tamanho, codificação e assinatura do arquivo antes de
// aceitar a foto. O token GitHub permanece exclusivamente no servidor.
function validateEncodedPublicPhoto(data){
  const encoded=data?.contentBase64;
  const declaredType=String(data?.type||'');
  if(!PHOTO_TYPES.includes(declaredType))return {error:'Envie uma imagem JPG, PNG ou WebP.',status:415};
  if(typeof encoded!=='string'||encoded.length<8||encoded.length%4!==0||encoded.length>Math.ceil(PHOTO_MAX_BYTES/3)*4)
    return {error:'A foto otimizada precisa ter até 600 KB.',status:413};
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return {error:'Dados da foto inválidos.',status:400};
  const padding=(encoded.endsWith('==')?2:encoded.endsWith('=')?1:0);
  const byteCount=encoded.length/4*3-padding;
  if(byteCount<=0||byteCount>PHOTO_MAX_BYTES)return {error:'A foto otimizada precisa ter até 600 KB.',status:413};
  const declaredSize=Number(data?.size);
  if(!Number.isSafeInteger(declaredSize)||declaredSize!==byteCount)
    return {error:'Tamanho da imagem não confere. Selecione novamente a foto.',status:400};
  // Somente o cabeçalho é decodificado aqui; não reprocessamos centenas de KB no Worker.
  let prefix;
  try{prefix=Uint8Array.from(atob(encoded.slice(0,Math.min(encoded.length,32))),c=>c.charCodeAt(0));}
  catch{return {error:'Codificação da imagem inválida.',status:400};}
  const actualType=photoType(prefix);
  if(actualType!==declaredType)return {error:'O conteúdo não corresponde ao formato da foto.',status:415};
  return {contentBase64:encoded,type:actualType,size:byteCount};
}
async function writePublicPhotoToGitHub(context,contentBase64,type,size,name='foto'){
  const token=String(context.env.GITHUB_PHOTOS_TOKEN||'').trim();
  if(!token)return json({error:'Configure o segredo GITHUB_PHOTOS_TOKEN no Cloudflare Pages.',code:'PHOTO_TOKEN_MISSING'},503);
  const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[type];
  const key=`gh-${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const path=`public/${PHOTO_DIR}/${key}`;
  const body=JSON.stringify({message:`Adicionar foto de produto ${key}`,content:contentBase64,branch:PHOTO_BRANCH});
  let stored;
  try{stored=await fetch(`https://api.github.com/repos/${PHOTO_REPO}/contents/${path}`,{
    method:'PUT',redirect:'manual',headers:{'authorization':`Bearer ${token}`,'accept':'application/vnd.github+json','content-type':'application/json','user-agent':'Universal-Pages-Photo-Upload','x-github-api-version':'2022-11-28'},body
  });}
  catch(err){
    console.error('Falha de rede no upload GitHub:',String(err?.name||'NetworkError'));
    // Nao usar HTTP 502: proxies Cloudflare podem substituir o JSON por uma
    // pagina HTML generica de Bad Gateway, ocultando o diagnostico.
    return json({error:'Falha de comunicação entre Cloudflare e GitHub. Nenhuma foto foi gravada.',code:'PHOTO_GITHUB_NETWORK',stage:'github-request'},424);
  }
  // Workers não aceita redirect:'error'; com 'manual' nenhum salto é seguido
  // e a credencial nunca é encaminhada para um destino redirecionado.
  if(stored.status>=300&&stored.status<400){
    console.error('GitHub redirecionou indevidamente o upload. HTTP:',stored.status);
    return json({error:'O GitHub retornou um redirecionamento inesperado. Nenhuma foto foi gravada.',code:'PHOTO_GITHUB_REDIRECT',githubStatus:stored.status,stage:'github-response'},424);
  }
  if(!stored.ok){
    console.error('GitHub recusou foto pública. HTTP:',stored.status);
    const status=stored.status;
    const detail=status===401?'Token GitHub inválido, expirado ou revogado.'
      :status===403?'Acesso negado pelo GitHub. Verifique a permissão Contents (Read and write), as restrições do token e o limite de requisições.'
      :status===404?'O token não consegue acessar o repositório universalvgsite/site-serrelhaeria-universal.'
      :status===409?'Conflito no GitHub ao gravar a imagem. Tente novamente.'
      :status===422?'O GitHub rejeitou o conteúdo enviado. Verifique o tamanho da imagem e o estado do repositório.'
      :status===429?'Limite de requisições do GitHub atingido. Tente mais tarde.'
      :`Resposta inesperada da API do GitHub (HTTP ${status}).`;
    // 424 sinaliza dependencia externa e preserva o JSON para o painel.
    // Nunca retornar a credencial nem cabecalhos de autorizacao.
    return json({error:`GitHub HTTP ${status}: ${detail}`,code:'PHOTO_GITHUB_REJECTED',githubStatus:status,stage:'github-response'},424);
  }
  return json({ok:true,key,scope:'public',url:`/${PHOTO_DIR}/${key}`,name,type,size,pendingDeploy:true});
}
async function uploadEncodedPublicPhoto(context,data){
  // Não decodificar nem reencodar 600 KB aqui: isso poderia exceder CPU Free.
  if(!context.env.GITHUB_PHOTOS_TOKEN)
    return json({error:'Configure o segredo GITHUB_PHOTOS_TOKEN no Cloudflare Pages.',code:'PHOTO_TOKEN_MISSING'},503);
  const parsed=validateEncodedPublicPhoto(data);
  if(parsed.error)return json({error:parsed.error,code:'PHOTO_INVALID',status:parsed.status},parsed.status);
  return writePublicPhotoToGitHub(context,parsed.contentBase64,parsed.type,parsed.size,String(data?.name||'foto'));
}
// Mantém compatibilidade com o upload antigo (ex.: anexos e painéis em cache).
// Para fotos novas, o painel usa /api/upload/public-photo, mais leve.
async function uploadPublicPhoto(context,file){
  const token=String(context.env.GITHUB_PHOTOS_TOKEN||'').trim();
  if(!token)return json({error:'Configure o segredo GITHUB_PHOTOS_TOKEN no Cloudflare Pages.'},503);
  if(!file.size||file.size>PHOTO_MAX_BYTES)return json({error:'A foto otimizada precisa ter até 600 KB.'},413);
  if(!PHOTO_TYPES.includes(file.type))return json({error:'Envie uma imagem JPG, PNG ou WebP.'},415);
  const bytes=new Uint8Array(await file.arrayBuffer());
  const type=photoType(bytes);
  if(type!==file.type)return json({error:'O conteúdo do arquivo não corresponde a uma imagem permitida.'},415);
  return writePublicPhotoToGitHub(context,photoBase64(bytes),type,file.size,file.name);
}
async function serveLegacyPublicPhoto(context,key){
  if(!SAFE_PHOTO_KEY.test(key))return new Response('Not found',{status:404});
  const assetUrl=new URL(`/${PHOTO_DIR}/${key}`,context.request.url);
  if(context.env.ASSETS){
    try{
      const asset=await context.env.ASSETS.fetch(new Request(assetUrl,{method:'HEAD'}));
      if(asset.ok&&PHOTO_TYPES.includes((asset.headers.get('content-type')||'').split(';')[0].trim().toLowerCase())){
        return new Response(null,{status:302,headers:{location:assetUrl.pathname,'cache-control':'public, max-age=3600'}});
      }
    }catch{ /* fallback para arquivos ainda não recuperados */ }
  }
  const config=storageConfig(context);
  if(!config)return new Response('Foto antiga ainda não recuperada.',{status:404,headers:{'cache-control':'no-store'}});
  return new Response(null,{status:302,headers:{location:storageObjectUrl(config,config.publicBucket,key,true),'cache-control':'no-store'}});
}

async function sha256(input){
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
function bytesToHex(bytes){ return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join(''); }
function hexToBytes(value){
  const hex=String(value||'').trim();
  if(!/^[0-9a-f]+$/i.test(hex) || hex.length%2!==0) throw new Error('Formato de hash inválido.');
  const out=new Uint8Array(hex.length/2);
  for(let i=0;i<out.length;i++) out[i]=Number.parseInt(hex.slice(i*2,i*2+2),16);
  return out;
}
function legacyBase64ToBytes(value){ return Uint8Array.from(atob(value),c=>c.charCodeAt(0)); }
function decodeStoredBytes(value){
  const raw=String(value||'').trim();
  return /^[0-9a-f]+$/i.test(raw) && raw.length%2===0 ? hexToBytes(raw) : legacyBase64ToBytes(raw);
}

async function hashPassword(password, saltB64){
  const salt = saltB64 ? decodeStoredBytes(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), {name:'PBKDF2'}, false, ['deriveBits']);
  // O runtime de produção do Cloudflare Workers limita PBKDF2 a 100.000 iterações.
  const bits = await crypto.subtle.deriveBits({name:'PBKDF2', hash:{name:'SHA-256'}, salt, iterations:100000}, key, 256);
  return {salt: bytesToHex(salt), hash: bytesToHex(new Uint8Array(bits))};
}
async function verifyPassword(password, salt, expected){
  const got = await hashPassword(password, salt);
  const expectedBytes=decodeStoredBytes(expected);
  return timingSafeEqual(got.hash,bytesToHex(expectedBytes));
}
function timingSafeEqual(a,b){
  if(a.length!==b.length) return false;
  let out=0; for(let i=0;i<a.length;i++) out |= a.charCodeAt(i)^b.charCodeAt(i);
  return out===0;
}

async function ensureSchema(DB){
  await DB.batch([
    DB.prepare(`CREATE TABLE IF NOT EXISTS app_state (id INTEGER PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL)`),
    DB.prepare(`CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, role TEXT NOT NULL,
      password_salt TEXT NOT NULL, password_hash TEXT NOT NULL, permissions TEXT NOT NULL DEFAULT '{}',
      active INTEGER NOT NULL DEFAULT 1, must_change_password INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    )`),
    DB.prepare(`CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL,
      user_agent TEXT, ip_hint TEXT
    )`),
    DB.prepare(`CREATE TABLE IF NOT EXISTS tracking_events (
      id TEXT PRIMARY KEY, event_type TEXT NOT NULL, product_id TEXT, source TEXT, medium TEXT, campaign TEXT,
      content TEXT, term TEXT, fbclid TEXT, page TEXT, referrer TEXT, created_at TEXT NOT NULL
    )`),
  ]);
  const row = await DB.prepare(`SELECT id FROM app_state WHERE id=?`).bind(STATE_ID).first();
  if(!row) await DB.prepare(`INSERT INTO app_state (id,data,updated_at) VALUES (?,?,?)`).bind(STATE_ID, JSON.stringify(DEFAULT_STATE), nowISO()).run();
}

async function getStateRecord(DB){
  const row = await DB.prepare(`SELECT data,updated_at FROM app_state WHERE id=?`).bind(STATE_ID).first();
  const raw = safeParse(row?.data, clone(DEFAULT_STATE));
  const empresa=normalizeCompany({...DEFAULT_STATE.empresa,...(raw.empresa||{})});
  const state = {
    ...clone(DEFAULT_STATE),
    ...raw,
    empresa,
    clientes:Array.isArray(raw.clientes)?raw.clientes:[],
    vendedores:Array.isArray(raw.vendedores)?raw.vendedores:[],
    produtores:Array.isArray(raw.produtores)?raw.produtores:[],
    produtos:Array.isArray(raw.produtos)?raw.produtos.map((p,i)=>normalizeProduct(p,i,empresa.categorias)):[],
    estoqueMateriais:Array.isArray(raw.estoqueMateriais)?raw.estoqueMateriais:[],
    movimentosEstoque:Array.isArray(raw.movimentosEstoque)?raw.movimentosEstoque:[],
    orcamentos:Array.isArray(raw.orcamentos)?raw.orcamentos:[],
    pedidos:Array.isArray(raw.pedidos)?raw.pedidos:[],
    auditoria:Array.isArray(raw.auditoria)?raw.auditoria:[]
  };
  return {state,version:row?.updated_at||''};
}
async function getState(DB){ return (await getStateRecord(DB)).state; }
function visibleState(state,user){
  const keys=ROLE_READ_COLLECTIONS[user?.role]||[];
  const out={};
  for(const key of keys) out[key]=clone(state[key]);
  if(!out.empresa) out.empresa=clone(DEFAULT_STATE.empresa);
  if(!out.produtos) out.produtos=[];
  return out;
}

async function getSession(context){
  const cookie = context.request.headers.get('cookie')||'';
  const token = cookie.split(';').map(x=>x.trim()).find(x=>x.startsWith('universal_session='))?.split('=')[1];
  if(!token) return null;
  const tokenHash = await sha256(token);
  const row = await context.env.DB.prepare(`SELECT s.expires_at,u.id,u.name,u.email,u.role,u.permissions,u.active,u.must_change_password
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?`).bind(tokenHash).first();
  if(!row || !row.active || row.expires_at <= nowISO()){
    if(row) await context.env.DB.prepare(`DELETE FROM sessions WHERE token_hash=?`).bind(tokenHash).run();
    return null;
  }
  return {
    id:row.id,name:row.name,email:row.email,role:row.role,
    permissions:safeParse(row.permissions,{}),mustChangePassword:Boolean(row.must_change_password),tokenHash
  };
}

function publicUser(u){ return {id:u.id,name:u.name,email:u.email,role:panelRole(u.role),permissions:{},mustChangePassword:Boolean(u.mustChangePassword)}; }
function requireAuth(user){ if(!user) return json({error:'Não autenticado.'},401); if(user.mustChangePassword) return json({error:'Troque sua senha para continuar.',code:'PASSWORD_CHANGE_REQUIRED'},403); return null; }

function getClientIp(req){
  const ip=req.headers.get('CF-Connecting-IP')||'';
  if(!ip) return '';
  const p=ip.split('.'); return p.length===4?`${p[0]}.${p[1]}.x.x`:ip.slice(0,12);
}

function findEntity(collection, entityId){
  if(!entityId) return collection;
  if(Array.isArray(collection)) return collection.find(x=>x?.id===entityId) ?? null;
  return collection;
}

async function saveState(context, user, incoming, auditMeta={}, expectedVersion=''){
  const rec = await getStateRecord(context.env.DB);
  const before = rec.state;
  if(expectedVersion && rec.version!==expectedVersion){
    throw new Response(JSON.stringify({error:'Os dados foram alterados por outro usuário. O painel foi atualizado; refaça esta alteração.',code:'STATE_CONFLICT'}),{status:409,headers:{'content-type':'application/json'}});
  }
  const allowed = ROLE_COLLECTIONS[user.role]||[];
  const merged = clone(before);
  for(const key of allowed){
    if(!Object.prototype.hasOwnProperty.call(incoming,key)) continue;
    merged[key]=key==='empresa'?{...before.empresa,...(incoming.empresa||{})}:incoming[key];
  }
  merged.empresa=normalizeCompany({...DEFAULT_STATE.empresa,...(merged.empresa||{})});
  const categories=merged.empresa.categorias;
  if(user.role==='administrador'&&Object.hasOwn(incoming.empresa||{},'categorias')){
    const submitted=incoming.empresa.categorias;
    if(!Array.isArray(submitted)||submitted.length>100||submitted.some(c=>typeof c?.nome!=='string'||typeof c?.rotulo!=='string'||!categories.some(n=>n.nome===c.nome.trim()&&n.rotulo===c.rotulo.trim()))||new Set(submitted.map(c=>categoryKey(c.nome))).size!==submitted.length||new Set(categories.map(c=>categoryKey(c.rotulo))).size!==categories.length)throw json({error:'Categorias inválidas ou duplicadas. Limite de 100 categorias.'},400);
  }
  // Categorias vinculadas, inclusive a produtos arquivados, não podem ser removidas.
  if(before.produtos.some(p=>!categories.some(c=>c.nome===p.categoria)))throw json({error:'Não é possível excluir uma categoria vinculada a produtos.'},400);
  const products=Array.isArray(merged.produtos)?merged.produtos:[];
  if(products.some(p=>!categories.some(c=>c.nome===p.categoria)))throw json({error:'Categoria não cadastrada.'},400);
  merged.produtos=allocateProductCodes(products.map((p,i)=>normalizeProduct(p,i,categories)),before.produtos||[],categories);

  const col=auditMeta.collection;
  const entityId=auditMeta.entityId;
  const beforeEntity=col&&Object.prototype.hasOwnProperty.call(before,col)?findEntity(before[col],entityId):null;
  const afterEntity=col&&Object.prototype.hasOwnProperty.call(merged,col)?findEntity(merged[col],entityId):null;
  const entry={
    id:id('aud'), at:nowISO(), userId:user.id, userName:user.name, role:user.role,
    action:auditMeta.action||'Alteração no sistema', detail:auditMeta.detail||'',
    collection:col||'', entityId:entityId||'', before:beforeEntity, after:afterEntity
  };
  merged.auditoria=[entry,...(before.auditoria||[])].slice(0,1200);
  const newVersion=nowISO();
  const result=await context.env.DB.prepare(`UPDATE app_state SET data=?, updated_at=? WHERE id=? AND updated_at=?`).bind(JSON.stringify(merged),newVersion,STATE_ID,rec.version).run();
  if(Number(result?.meta?.changes||0)!==1){
    throw new Response(JSON.stringify({error:'Os dados foram alterados por outro usuário. O painel foi atualizado; refaça esta alteração.',code:'STATE_CONFLICT'}),{status:409,headers:{'content-type':'application/json'}});
  }
  return {state:merged,version:newVersion};
}

async function route(context){
  const req=context.request, url=new URL(req.url), method=req.method.toUpperCase();
  const path=url.pathname.replace(/^\/api\/?/,'');
  const seg=path.split('/').filter(Boolean).map(decodeURIComponent);
  // Fotos antigas não consultam D1 nem sessões públicas.
  if(seg[0]==='media'&&seg[1]==='public'&&['GET','HEAD'].includes(method))return serveLegacyPublicPhoto(context,seg.slice(2).join('/'));
  // Consulta leve: o polling do contador não cria tabelas nem consulta sessões.
  if(path==='black-friday/status' && method==='GET'){
    const row=await context.env.DB.prepare(`SELECT json_extract(data,'$.empresa') AS empresa FROM app_state WHERE id=?`).bind(STATE_ID).first();
    return json(blackFridayStatus(safeParse(row?.empresa,{})));
  }
  if(path==='feirao-de-natal/status' && method==='GET'){
    const row=await context.env.DB.prepare(`SELECT json_extract(data,'$.empresa') AS empresa FROM app_state WHERE id=?`).bind(STATE_ID).first();
    return json(natalStatus(safeParse(row?.empresa,{})));
  }
  // Rota rápida e autenticada: dispensa 4 CREATE TABLE e conversão Base64 no Worker.
  // Evita excesso de CPU no plano gratuito, sem tocar no D1 nem nos produtos.
  if(path==='upload/public-photo' && method==='POST'){
    const user=await getSession(context);
    const authError=requireAuth(user);
    if(authError)return authError;
    const origin=req.headers.get('origin');
    if(origin&&origin!==url.origin)return json({error:'Origem não permitida.'},403);
    if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))
      return json({error:'Formato de upload inválido.'},415);
    const declaredLength=Number(req.headers.get('content-length')||0);
    if(declaredLength>900000)return json({error:'Foto excede o limite permitido.'},413);
    let data;
    try{data=await req.json()}catch{return json({error:'Dados da foto inválidos.'},400);}
    return uploadEncodedPublicPhoto(context,data);
  }
  await ensureSchema(context.env.DB);
  const user=await getSession(context);

  if(path==='health' && method==='GET') return json({ok:true,service:'Universal',storage:context.env.GITHUB_PHOTOS_TOKEN?'github':'github_not_configured',privateStorage:storageConfig(context)?'supabase':'not_configured',time:nowISO()});

  if(path==='bootstrap/status' && method==='GET'){
    const row=await context.env.DB.prepare(`SELECT COUNT(*) c FROM users`).first();
    return json({needsBootstrap:Number(row?.c||0)===0});
  }
  if(path==='bootstrap' && method==='POST'){
    const row=await context.env.DB.prepare(`SELECT COUNT(*) c FROM users`).first();
    if(Number(row?.c||0)>0) return json({error:'Administrador inicial já configurado.'},409);
    const body=await req.json(); const name=String(body.name||'').trim(); const email=normalizeEmail(body.email); const password=String(body.password||'');
    if(name.length<2 || !email.includes('@') || password.length<8) return json({error:'Informe nome, e-mail e senha com pelo menos 8 caracteres.'},400);
    let ph;
    try{ ph=await hashPassword(password) }
    catch(err){ console.error('Falha ao proteger a senha inicial.',err); return json({error:'Falha ao proteger a senha. Atualize a implantação e tente novamente.',code:'BOOTSTRAP_PASSWORD_HASH'},500) }
    const uid=id('usr'); const t=nowISO();
    try{
      await context.env.DB.prepare(`INSERT INTO users (id,name,email,role,password_salt,password_hash,permissions,active,must_change_password,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
        .bind(uid,name,email,'administrador',ph.salt,ph.hash,'{}',1,0,t,t).run();
    }catch(err){ console.error('Falha ao gravar o administrador inicial.',err); return json({error:'Falha ao gravar o administrador no banco de dados.',code:'BOOTSTRAP_DATABASE_INSERT'},500) }
    return json({ok:true});
  }

  if(path==='login' && method==='POST'){
    const body=await req.json(); const email=normalizeEmail(body.email); const password=String(body.password||'');
    const row=await context.env.DB.prepare(`SELECT * FROM users WHERE email=?`).bind(email).first();
    if(!row || !row.active || !await verifyPassword(password,row.password_salt,row.password_hash)) return json({error:'E-mail ou senha inválidos.'},401);
    const token=crypto.randomUUID()+crypto.randomUUID(); const tokenHash=await sha256(token); const expires=new Date(Date.now()+SESSION_DAYS*86400000).toISOString();
    await context.env.DB.prepare(`INSERT INTO sessions (token_hash,user_id,expires_at,created_at,user_agent,ip_hint) VALUES (?,?,?,?,?,?)`)
      .bind(tokenHash,row.id,expires,nowISO(),(req.headers.get('user-agent')||'').slice(0,180),getClientIp(req)).run();
    const cookie=`universal_session=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_DAYS*86400}`;
    return json({ok:true,user:publicUser({id:row.id,name:row.name,email:row.email,role:row.role,mustChangePassword:Boolean(row.must_change_password)})},200,{'set-cookie':cookie});
  }
  if(path==='logout' && method==='POST'){
    if(user) await context.env.DB.prepare(`DELETE FROM sessions WHERE token_hash=?`).bind(user.tokenHash).run();
    return json({ok:true},200,{'set-cookie':'universal_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0'});
  }
  if(path==='me' && method==='GET') return user?json({user:publicUser(user)}):json({error:'Não autenticado.'},401);

  if(path==='change-password' && method==='POST'){
    if(!user) return json({error:'Não autenticado.'},401);
    const body=await req.json(); const password=String(body.password||'');
    if(password.length<8) return json({error:'A nova senha precisa ter pelo menos 8 caracteres.'},400);
    const ph=await hashPassword(password);
    await context.env.DB.prepare(`UPDATE users SET password_salt=?,password_hash=?,must_change_password=0,updated_at=? WHERE id=?`).bind(ph.salt,ph.hash,nowISO(),user.id).run();
    return json({ok:true});
  }

  if(path==='catalog' && method==='GET'){
    const state=await getState(context.env.DB);
    const products=(state.produtos||[]).filter(p=>!p.arquivado && p.siteAtivo!==false && p.status!=='indisponivel').sort((a,b)=>(Number(a.ordem)||999)-(Number(b.ordem)||999));
    const empresa={...state.empresa};
    return json({empresa,products});
  }

  // Black Friday: somente os produtos selecionados no painel e no mesmo D1.
  // A API não expõe outros registros do painel ou preços não promocionais.
  if(path==='black-friday' && method==='GET'){
    const state=await getState(context.env.DB);
    const campaignStatus=blackFridayStatus(state.empresa);
    const {ativa}=campaignStatus;
    const produtos=(!ativa?[]:(state.produtos||[])).filter(p=>
      ['Portão','Porta','Lixeira'].includes(p.categoria) && p.blackFridayAtiva===true && !p.arquivado &&
      p.siteAtivo!==false && p.status!=='indisponivel' && Boolean(p.imagem) &&
      Number(p.preco)>0 && Number(p.precoBlackFriday)>0 &&
      Number(p.precoBlackFriday)<Number(p.preco)
    ).sort((a,b)=>(Number(a.ordem)||999)-(Number(b.ordem)||999))
     .map(p=>({
       id:p.id,codigo:p.codigo,categoria:p.categoria,
       nome:p.nome||`${p.categoria} ${p.codigo}`,
       descricao:p.descricaoPublica||p.descricao||'',
       imagem:p.imagem,precoAnterior:Number(p.preco),
       precoPromocional:Number(p.precoBlackFriday)
     }));
    const whatsapp=String(state.empresa?.whatsapp||'556536844696').replace(/\D/g,'');
    return json({...campaignStatus,produtos,whatsapp});
  }

  if(path==='feirao-de-natal' && method==='GET'){
    const state=await getState(context.env.DB);
    const campaignStatus=natalStatus(state.empresa);
    const {ativa}=campaignStatus;
    const produtos=(!ativa?[]:(state.produtos||[])).filter(p=>
      p.natalAtiva===true && !p.arquivado &&
      p.siteAtivo!==false && p.status!=='indisponivel' && Boolean(p.imagem) &&
      Number(p.preco)>0 && Number(p.precoNatal)>0 &&
      Number(p.precoNatal)<Number(p.preco)
    ).sort((a,b)=>(Number(a.ordem)||999)-(Number(b.ordem)||999))
     .map(p=>({
       id:p.id,codigo:p.codigo,categoria:p.categoria,
       nome:p.nome||`${p.categoria} ${p.codigo}`,
       descricao:p.descricaoPublica||p.descricao||'',
       imagem:p.imagem,precoAnterior:Number(p.preco),
       precoPromocional:Number(p.precoNatal)
     }));
    const whatsapp=String(state.empresa?.whatsapp||'556536844696').replace(/\D/g,'');
    return json({...campaignStatus,produtos,whatsapp});
  }

  if(path==='track' && method==='POST'){
    const body=await req.json().catch(()=>({}));
    const t={id:id('evt'),event_type:String(body.eventType||'event').slice(0,50),product_id:String(body.productId||'').slice(0,80),source:String(body.source||'').slice(0,120),medium:String(body.medium||'').slice(0,120),campaign:String(body.campaign||'').slice(0,180),content:String(body.content||'').slice(0,180),term:String(body.term||'').slice(0,180),fbclid:String(body.fbclid||'').slice(0,250),page:String(body.page||url.pathname).slice(0,500),referrer:String(body.referrer||'').slice(0,500),created_at:nowISO()};
    await context.env.DB.prepare(`INSERT INTO tracking_events (id,event_type,product_id,source,medium,campaign,content,term,fbclid,page,referrer,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(t.id,t.event_type,t.product_id,t.source,t.medium,t.campaign,t.content,t.term,t.fbclid,t.page,t.referrer,t.created_at).run();
    return json({ok:true});
  }

  if(seg[0]==='media' && method==='GET'){
    const scope=seg[1], key=seg.slice(2).join('/');
    if(!key) return new Response('Not found',{status:404});
    if(scope!=='public') { const er=requireAuth(user); if(er) return er; }
    const config=storageConfig(context);
    if(!config) return new Response('Supabase Storage não configurado.',{status:503});
    const bucket=bucketForScope(config,scope);
    if(scope==='public') return Response.redirect(storageObjectUrl(config,bucket,key,true),302);
    const stored=await fetch(storageObjectUrl(config,bucket,key),{headers:storageHeaders(config.secretKey)});
    if(stored.status===404) return new Response('Not found',{status:404});
    if(!stored.ok){
      console.error('Falha ao ler arquivo privado no Supabase Storage.',stored.status);
      return new Response('Falha ao acessar arquivo.',{status:502});
    }
    const headers=new Headers({'cache-control':'private, no-store'});
    for(const name of ['content-type','content-length','content-disposition','etag']){
      const value=stored.headers.get(name); if(value) headers.set(name,value);
    }
    return new Response(stored.body,{headers});
  }

  const authErr=requireAuth(user); if(authErr) return authErr;

  if(path==='state' && method==='GET'){
    const rec=await getStateRecord(context.env.DB);
    return json({state:visibleState(rec.state,user),version:rec.version,user:publicUser(user)});
  }
  if(path==='state' && method==='PUT'){
    const body=await req.json();
    if(!body?.state) return json({error:'Estado inválido.'},400);
    try{
      const saved=await saveState(context,user,body.state,body.audit||{},String(body.version||''));
      return json({ok:true,state:visibleState(saved.state,user),version:saved.version});
    } catch(e){ if(e instanceof Response) return e; throw e; }
  }

  if(path==='metrics' && method==='GET'){
    const params=new URL(req.url).searchParams;
    const from=/^\d{4}-\d{2}-\d{2}$/.test(params.get('from')||'')?params.get('from'):'';
    const to=/^\d{4}-\d{2}-\d{2}$/.test(params.get('to')||'')?params.get('to'):'';
    if(from&&to&&from>to) return json({error:'Período inválido.'},400);
    const dateFilter=from&&to?` AND date(created_at,'-4 hours') BETWEEN ? AND ?`:'';
    const dateParams=from&&to?[from,to]:[];
    const bio=`source='instagram' AND medium='bio' AND campaign='link_bio'`;
    const bf=`campaign='black_friday_2026'`;
    const generalPage=`(event_type='page_view' OR (event_type='visit' AND campaign IN ('black_friday_2026','feirao_natal_2026')))`;
    const count=async(scope,extra='',params=[])=>{
      const stmt=context.env.DB.prepare(`SELECT COUNT(*) total FROM tracking_events WHERE ${scope}${extra}`);
      const row=await (params.length?stmt.bind(...params):stmt).first();
      return Number(row?.total||0);
    };
    // Horário local de Mato Grosso: UTC-4.
    const today=` AND date(created_at,'-4 hours')=date('now','-4 hours')`;
    const week=` AND date(created_at,'-4 hours')>=date('now','-4 hours','-6 days')`;
    const month=` AND date(created_at,'-4 hours')>=date('now','-4 hours','start of month')`;
    const bfVisit=`event_type='visit' AND ${bf}`;
    const bfWa=`event_type='whatsapp_click' AND ${bf}`;
    const [siteToday,siteWeek,siteMonth,siteTotal,sitePeriod,siteWhatsapp,
      bioToday,bioWeek,bioMonth,bioTotal,bioPeriod,bioWhatsapp,
      bfToday,bfWeek,bfMonth,bfTotal,bfPeriod,bfWhatsapp,bfWhatsappTotal]=await Promise.all([
      count(generalPage,today),count(generalPage,week),count(generalPage,month),count(generalPage),count(generalPage,dateFilter,dateParams),count("event_type='whatsapp_click'",dateFilter,dateParams),
      count(`event_type='page_view' AND ${bio}`,today),count(`event_type='page_view' AND ${bio}`,week),count(`event_type='page_view' AND ${bio}`,month),count(`event_type='page_view' AND ${bio}`),count(`event_type='page_view' AND ${bio}`,dateFilter,dateParams),count(`event_type='whatsapp_click' AND ${bio}`,dateFilter,dateParams),
      count(bfVisit,today),count(bfVisit,week),count(bfVisit,month),count(bfVisit),count(bfVisit,dateFilter,dateParams),count(bfWa,dateFilter,dateParams),count(bfWa)
    ]);
    const natalVisit="event_type='visit' AND campaign='feirao_natal_2026'";
    const natalWa="event_type='whatsapp_click' AND campaign='feirao_natal_2026'";
    const [natalToday,natalWeek,natalMonth,natalTotal,natalPeriod,natalWhatsappClicks]=await Promise.all([
      count(natalVisit,today),count(natalVisit,week),count(natalVisit,month),count(natalVisit),count(natalVisit,dateFilter,dateParams),count(natalWa,dateFilter,dateParams)]);
    return json({
      natalToday,natalWeek,natalMonth,natalTotal,natalPeriod,natalWhatsappClicks,
      today:siteToday,week:siteWeek,month:siteMonth,total:siteTotal,period:sitePeriod,
      periodFrom:from||null,periodTo:to||null,whatsappClicks:siteWhatsapp,
      bioToday,bioWeek,bioMonth,bioTotal,bioPeriod,bioWhatsappClicks:bioWhatsapp,
      bfToday,bfWeek,bfMonth,bfTotal,bfPeriod,bfWhatsappClicks:bfWhatsapp,bfWhatsappTotal
    });
  }

  if(path==='upload' && method==='POST'){
    // Somente usuários autenticados do painel podem gravar arquivos nos armazenamentos.
    const authError=requireAuth(user);
    if(authError)return authError;
    const origin=req.headers.get('origin');
    if(origin&&origin!==url.origin)return json({error:'Origem não permitida.'},403);
    const form=await req.formData(); const file=form.get('file'); let scope=String(form.get('scope')||'private');
    if(scope!=='public') scope='private';
    if(!(file instanceof File)) return json({error:'Arquivo ausente.'},400);
    if(scope==='public')return uploadPublicPhoto(context,file);
    const config=storageConfig(context);
    if(!config)return json({error:'Supabase Storage de anexos privados não configurado.'},503);
    const maxBytes=12*1024*1024;
    if(file.size>maxBytes) return json({error:`Arquivo excede ${scope==='public'?3:12} MB.`},413);
    const allowed=scope==='public'?['image/jpeg','image/png','image/webp']:['image/jpeg','image/png','image/webp','application/pdf'];
    if(!allowed.includes(file.type)) return json({error:'Tipo de arquivo não permitido.'},415);
    const ext=(file.name.split('.').pop()||'bin').replace(/[^a-z0-9]/gi,'').toLowerCase();
    const key=`${Date.now()}-${crypto.randomUUID().slice(0,10)}.${ext}`;
    const bucket=bucketForScope(config,scope);
    const uploaded=await fetch(storageObjectUrl(config,bucket,key),{
      method:'POST',
      headers:storageHeaders(config.secretKey,{'content-type':file.type,'cache-control':scope==='public'?'86400':'3600','x-upsert':'false'}),
      body:file.stream()
    });
    if(!uploaded.ok){
      console.error('Falha no upload para o Supabase Storage.',uploaded.status);
      return json({error:'Não foi possível armazenar o arquivo. Confira os buckets e as variáveis do Supabase.'},502);
    }
    return json({ok:true,key,scope,url:`/api/media/${scope}/${encodeURIComponent(key)}`,name:file.name,type:file.type,size:file.size});
  }

  if(path==='users' && method==='GET'){
    if(user.role!=='administrador') return json({error:'Acesso restrito ao administrador.'},403);
    const rs=await context.env.DB.prepare(`SELECT id,name,email,role,permissions,active,must_change_password,created_at,updated_at FROM users ORDER BY name`).all();
    return json({users:(rs.results||[]).map(r=>({id:r.id,name:r.name,email:r.email,role:panelRole(r.role),active:Boolean(r.active),mustChangePassword:Boolean(r.must_change_password),createdAt:r.created_at,updatedAt:r.updated_at}))});
  }
  if(path==='users' && method==='POST'){
    if(user.role!=='administrador') return json({error:'Acesso restrito ao administrador.'},403);
    const b=await req.json(); const name=String(b.name||'').trim(), email=normalizeEmail(b.email), role=String(b.role||'cadastrador'), password=String(b.password||'');
    if(name.length<2||!email.includes('@')||password.length<8) return json({error:'Dados inválidos. A senha temporária precisa ter 8 caracteres ou mais.'},400);
    if(!['administrador','cadastrador'].includes(role)) return json({error:'Perfil inválido.'},400);
    const ph=await hashPassword(password), uid=id('usr'), t=nowISO(), perms={};
    try{
      await context.env.DB.prepare(`INSERT INTO users (id,name,email,role,password_salt,password_hash,permissions,active,must_change_password,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`).bind(uid,name,email,role,ph.salt,ph.hash,JSON.stringify(perms),1,1,t,t).run();
    }catch{return json({error:'Já existe um usuário com esse e-mail.'},409)}
    return json({ok:true,id:uid});
  }
  if(seg[0]==='users' && seg[1] && method==='PUT'){
    if(user.role!=='administrador') return json({error:'Acesso restrito ao administrador.'},403);
    const uid=seg[1]; const b=await req.json(); const role=String(b.role||'cadastrador');
    if(!['administrador','cadastrador'].includes(role)) return json({error:'Perfil inválido.'},400);
    const target=await context.env.DB.prepare(`SELECT id,role,active FROM users WHERE id=?`).bind(uid).first();
    if(!target) return json({error:'Usuário não encontrado.'},404);
    const active=b.active!==false;
    if(uid===user.id&&!active) return json({error:'Você não pode desativar o próprio acesso.'},400);
    if(target.role==='administrador'&&target.active&&(role!=='administrador'||!active)){
      const admins=await context.env.DB.prepare(`SELECT COUNT(*) total FROM users WHERE role='administrador' AND active=1`).first();
      if(Number(admins?.total||0)<=1) return json({error:'Mantenha pelo menos um administrador ativo.'},400);
    }
    await context.env.DB.prepare(`UPDATE users SET name=?,role=?,permissions=?,active=?,updated_at=? WHERE id=?`).bind(String(b.name||'').trim(),role,'{}',active?1:0,nowISO(),uid).run();
    if(!active) await context.env.DB.prepare(`DELETE FROM sessions WHERE user_id=?`).bind(uid).run();
    return json({ok:true});
  }
  if(seg[0]==='users' && seg[1] && seg[2]==='reset-password' && method==='POST'){
    if(user.role!=='administrador') return json({error:'Acesso restrito ao administrador.'},403);
    const b=await req.json(); const password=String(b.password||''); if(password.length<8) return json({error:'Senha temporária precisa ter pelo menos 8 caracteres.'},400);
    const ph=await hashPassword(password); await context.env.DB.prepare(`UPDATE users SET password_salt=?,password_hash=?,must_change_password=1,updated_at=? WHERE id=?`).bind(ph.salt,ph.hash,nowISO(),seg[1]).run();
    await context.env.DB.prepare(`DELETE FROM sessions WHERE user_id=?`).bind(seg[1]).run(); return json({ok:true});
  }

  return json({error:'Rota não encontrada.'},404);
}

export async function onRequest(context){
  try{return await route(context)}catch(err){
    console.error(err); return json({error:'Erro interno do sistema.'},500);
  }
}

export {photoType,photoBase64,uploadPublicPhoto,uploadEncodedPublicPhoto,validateEncodedPublicPhoto,serveLegacyPublicPhoto,blackFridayStatus,normalizeBFDeadline,natalStatus,normalizeNatalDeadline,normalizeCategories,normalizeProduct,allocateProductCodes};
