const $=(selector,root=document)=>root.querySelector(selector);
const $$=(selector,root=document)=>[...root.querySelectorAll(selector)];

let state={empresa:{whatsapp:'556536844696',adicionalPortaoSocial:'',adicionalFechaduraTetra:''},produtos:[]};
let stateVersion='';
let currentUser=null;
let currentView='dashboard';
let usersCache=[];
let metrics={today:0,week:0,month:0,total:0,period:0,whatsappClicks:0,bioToday:0,bioWeek:0,bioMonth:0,bioTotal:0,bioPeriod:0,bioWhatsappClicks:0,bfToday:0,bfWeek:0,bfMonth:0,bfTotal:0,bfPeriod:0,bfWhatsappClicks:0,bfWhatsappTotal:0};
let metricsFilter={from:'',to:''};

const viewText={
  dashboard:['Resumo','Acessos e contatos recebidos pelo site.'],
  produtos:['Produtos','Cadastre produtos que aparecem no catálogo.'],
  categorias:['Categorias','Organize as categorias do catálogo e cadastre novas opções.'],
  blackFriday:['Feirão de Natal','Selecione os produtos participantes e acompanhe o desempenho da campanha.'],
  usuarios:['Usuários','Controle quem administra ou cadastra produtos.']
};
const defaultCategories=[{nome:'Portão',rotulo:'Portões',prefixo:'POR'},{nome:'Porta',rotulo:'Portas',prefixo:'PTA'},{nome:'Lixeira',rotulo:'Lixeiras',prefixo:'LIX'}];
function categories(){return Array.isArray(state.empresa.categorias)?state.empresa.categorias:defaultCategories;}

function esc(value=''){return String(value).replace(/[&<>'"]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[char]))}
function brl(value){return new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(value)||0)}
function uid(prefix='id'){return `${prefix}_${Date.now().toString(36)}_${crypto.randomUUID().slice(0,8)}`}
function roleLabel(role){return role==='administrador'?'Administrador':'Cadastrador'}
function canManageUsers(){return currentUser?.role==='administrador'}
function canManageSettings(){return currentUser?.role==='administrador'}
function toast(message){const box=$('#toast');box.textContent=message;box.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>box.classList.remove('show'),3200)}
function modal(html){$('#modalContent').innerHTML=html;if(!$('#modal').open)$('#modal').showModal()}
function closeModal(){if($('#modal').open)$('#modal').close();$('#modalContent').innerHTML='';if(productPhotoPreviewUrl){URL.revokeObjectURL(productPhotoPreviewUrl);productPhotoPreviewUrl=''}}

async function api(path,options={}){
  const response=await fetch('/api/'+path,{credentials:'same-origin',...options,headers:{...(options.body instanceof FormData?{}:{'content-type':'application/json'}),...(options.headers||{})}});
  let data={};
  try{data=await response.json()}catch{}
  if(!response.ok){
    const fallback=response.status===502
      ?'Erro HTTP 502 no servidor Cloudflare; a foto não foi gravada. Confira a implantação ou os logs de Functions.'
      :`Falha HTTP ${response.status} ao comunicar com o servidor.`;
    const error=new Error(data.error||fallback);error.status=response.status;error.code=data.code;throw error;
  }
  return data;
}

function showAuth(type){
  $('#authScreen').hidden=false;
  $('#appShell').hidden=true;
  $('#bootstrapBox').hidden=type!=='bootstrap';
  $('#loginBox').hidden=type!=='login';
  $('#authError').hidden=true;
}
function authError(message){$('#authError').textContent=message;$('#authError').hidden=false}

async function initAuth(){
  try{
    const status=await api('bootstrap/status');
    if(status.needsBootstrap){showAuth('bootstrap');return}
    try{
      const response=await api('me');
      currentUser=response.user;
      if(currentUser.mustChangePassword){$('#authScreen').hidden=true;forcePasswordChange();return}
      await enterApp();
    }catch{showAuth('login')}
  }catch{showAuth('login');authError('Não foi possível conectar ao banco de dados. Confira o binding D1 chamado DB no Cloudflare.')}
}

async function bootstrap(){
  try{
    await api('bootstrap',{method:'POST',body:JSON.stringify({name:$('#bootName').value,email:$('#bootEmail').value,password:$('#bootPassword').value})});
    showAuth('login');$('#loginEmail').value=$('#bootEmail').value;toast('Administrador criado. Faça o login.');
  }catch(error){authError(error.message)}
}
async function login(){
  try{
    const response=await api('login',{method:'POST',body:JSON.stringify({email:$('#loginEmail').value,password:$('#loginPassword').value})});
    currentUser=response.user;
    if(currentUser.mustChangePassword){$('#authScreen').hidden=true;forcePasswordChange();return}
    await enterApp();
  }catch(error){authError(error.message)}
}
function forcePasswordChange(){
  modal(`<div class="modalHead"><strong>Troca obrigatória de senha</strong></div><div class="modalBody"><div class="notice">Defina uma nova senha com pelo menos 8 caracteres antes de acessar o painel.</div><div style="height:16px"></div><label class="field"><span>Nova senha</span><input id="newPassword" type="password" minlength="8" autocomplete="new-password"></label></div><div class="modalFoot"><button class="btn primary" id="changePasswordBtn">Salvar nova senha</button></div>`);
  $('#changePasswordBtn').onclick=changePasswordNow;
}
async function changePasswordNow(){
  try{await api('change-password',{method:'POST',body:JSON.stringify({password:$('#newPassword').value})});currentUser.mustChangePassword=false;closeModal();await enterApp();toast('Senha alterada.')}catch(error){toast(error.message)}
}
async function enterApp(){
  const response=await api('state');
  state={empresa:{whatsapp:'556536844696',adicionalPortaoSocial:'',adicionalFechaduraTetra:'',...(response.state?.empresa||{})},produtos:Array.isArray(response.state?.produtos)?response.state.produtos:[]};
  stateVersion=response.version||'';
  currentUser=response.user||currentUser;
  $('#authScreen').hidden=true;$('#appShell').hidden=false;
  applyUserUI();
  await loadMetrics();
  switchView(['usuarios','categorias'].includes(currentView)&&!canManageUsers()?'dashboard':currentView);
}
async function logout(){try{await api('logout',{method:'POST'})}catch{}location.reload()}

function applyUserUI(){
  const initials=(currentUser?.name||'U').split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase();
  $('#userChip').innerHTML=`<div class="avatar">${esc(initials)}</div><div><strong>${esc(currentUser?.name||'Usuário')}</strong><small>${roleLabel(currentUser?.role)}</small></div>`;
  $('#sideUser').textContent=`${currentUser?.name||'Usuário'} · ${roleLabel(currentUser?.role)}`;
  $$('.adminOnly').forEach(element=>element.hidden=!canManageUsers());
}
function switchView(view){
  if(['usuarios','categorias'].includes(view)&&!canManageUsers()){toast('Acesso restrito ao administrador.');return}
  const target=document.getElementById(`view-${view}`);
  if(!Object.hasOwn(viewText,view)||!target){toast('Não foi possível abrir esta aba. Atualize a página.');return;}
  currentView=view;
  $$('.view').forEach(element=>element.classList.toggle('active',element.id===`view-${view}`));
  $$('.navBtn').forEach(button=>button.classList.toggle('active',button.dataset.view===view));
  $('#pageTitle').textContent=viewText[view][0];$('#pageSubtitle').textContent=viewText[view][1];
  if(view==='dashboard'){renderDashboard();loadMetrics()}
  if(view==='produtos')renderProducts();
  if(view==='categorias'){try{renderCategories()}catch(error){console.error('Categorias:',error);target.innerHTML='<div class="sectionCard empty"><strong>Não foi possível carregar as categorias.</strong>Atualize a página e tente novamente. <button class="btn small" id="retryCategories">Tentar novamente</button></div>';$('#retryCategories').onclick=()=>switchView('categorias');}}
  if(view==='blackFriday'){renderBlackFriday();loadMetrics()}
  if(view==='usuarios')loadUsers();
  window.scrollTo(0,0);
}

function metricsQuery(){
  return metricsFilter.from&&metricsFilter.to?`?from=${encodeURIComponent(metricsFilter.from)}&to=${encodeURIComponent(metricsFilter.to)}`:'';
}
async function loadMetrics(){
  try{metrics=await api('metrics'+metricsQuery());renderDashboard();if(currentView==='blackFriday')renderBlackFriday()}catch(error){if(currentView==='dashboard')toast(error.message)}
}
function metricCard(label,value,detail,type=''){
  const icon=type==='whatsapp'?'<path d="M12 21a9 9 0 1 0-7.6-4.2L3 22l5.4-1.4A9 9 0 0 0 12 21z"/><path d="M8.5 7.8c.5 4 3.7 7.1 7.7 7.7"/>':'<path d="M2 12s3.7-6 10-6 10 6 10 6-3.7 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/>';
  return `<article class="metricCard ${type}"><div class="metricIcon"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg></div><span>${label}</span><strong>${Number(value||0).toLocaleString('pt-BR')}</strong><p>${detail}</p></article>`;
}
function renderDashboard(){
  const view=$('#view-dashboard');if(!view)return;
  const periodLabel=metricsFilter.from&&metricsFilter.to?`De ${metricsFilter.from.split('-').reverse().join('/')} até ${metricsFilter.to.split('-').reverse().join('/')}`:'Escolha as datas para filtrar';
  const cards=(prefix='')=>prefix?`${metricCard('Acessos hoje',metrics.bioToday,'Data atual no horário de Cuiabá')}${metricCard('Acessos na semana',metrics.bioWeek,'Últimos 7 dias')}${metricCard('Acessos no mês',metrics.bioMonth,'Mês atual')}${metricCard('Período selecionado',metrics.bioPeriod,periodLabel)}${metricCard('Total da bio',metrics.bioTotal,'Todos os acessos da campanha')}${metricCard('WhatsApp no período',metrics.bioWhatsappClicks,'Cliques pelo link da bio no intervalo','whatsapp')}`:`${metricCard('Acessos hoje',metrics.today,'Data atual no horário de Cuiabá')}${metricCard('Acessos na semana',metrics.week,'Últimos 7 dias')}${metricCard('Acessos no mês',metrics.month,'Mês atual')}${metricCard('Período selecionado',metrics.period,periodLabel)}${metricCard('Total de acessos',metrics.total,'Todos os acessos do site')}${metricCard('WhatsApp no período',metrics.whatsappClicks,'Cliques registrados no intervalo','whatsapp')}`;
  view.innerHTML=`<div class="analyticsToolbar"><div><strong>Visualização de acessos</strong><span>Escolha o período para comparar o site inteiro e o link da bio.</span></div><div class="dateFilter"><label>De <input id="metricsFrom" type="date" value="${metricsFilter.from}"></label><label>Até <input id="metricsTo" type="date" value="${metricsFilter.to}"></label><button class="btn primary small" id="applyMetricsBtn">Aplicar período</button><button class="btn small" id="clearMetricsBtn">Limpar</button></div></div><section class="analyticsSection"><div class="analyticsSectionHead"><strong>Acessos gerais do site</strong><span>Todos os visitantes, independentemente da origem.</span></div><div class="metricGrid">${cards()}</div></section><section class="analyticsSection bioAnalytics"><div class="analyticsSectionHead"><strong>Acessos pelo link da bio</strong><span>Instagram · campanha link_bio</span></div><div class="metricGrid">${cards('bio')}</div></section><section class="analyticsSection bfAnalytics"><div class="analyticsSectionHead"><strong>Black Friday — acessos exclusivos da campanha</strong><span>Visitas à landing page e cliques nos produtos</span></div><div class="metricGrid">${bfMetricCards(periodLabel)}</div></section><div class="dashboardNote"><strong>Como excluir seus testes da leitura</strong><br>Escolha uma data inicial e final. O histórico não é apagado; apenas o período exibido é alterado.</div>`;
  $('#applyMetricsBtn').onclick=()=>{const from=$('#metricsFrom').value,to=$('#metricsTo').value;if((from&&!to)||(!from&&to)||from>to){toast('Informe um período válido.');return}metricsFilter={from,to};loadMetrics()};
  $('#clearMetricsBtn').onclick=()=>{metricsFilter={from:'',to:''};loadMetrics()};
}

function isPromotion(p){return Boolean(p.promocaoAtiva&&Number(p.preco)>0&&Number(p.precoPromocional)>0&&Number(p.precoPromocional)<Number(p.preco))}
function productValueMarkup(product){
  if(!(Number(product.preco)>0))return '<span class="muted">Solicite orçamento</span>';
  if(isPromotion(product))return `<span class="oldValue">${brl(product.preco)}</span><span class="priceText">${brl(product.precoPromocional)}</span>`;
  return `<span class="priceText">${brl(product.preco)}</span>`;
}
function productThumb(product){return product.imagem?`<img class="productThumb" src="${esc(product.imagem)}" alt="">`:'<span class="productThumb placeholder">SEM FOTO</span>'}
function configuredMoney(value){return Number(value)>0?Number(value):null}
function configuredMoneyLabel(value){const amount=configuredMoney(value);return amount==null?'Não configurado':brl(amount)}
function productFeatureSummary(product){
  const labels=[];
  if(product.categoria==='Portão'){
    if(product.temPortaoSocial)labels.push('Portão social incluso');
    else if(product.permiteAdicionarPortaoSocial)labels.push('Portão social opcional');
  }
  if((product.categoria==='Porta'||product.temPortaoSocial)&&product.tipoFechadura){
    labels.push(`Fechadura ${product.tipoFechadura==='tetra'?'tetra':'normal'}`);
  }
  return labels.length?`<span class="featureSummary">${labels.map(esc).join(' · ')}</span>`:'';
}
function addOnSettingsMarkup(){
  const editButton=canManageSettings()?'<button class="btn primary" id="editAddOnSettingsBtn">Alterar valores</button>':'<span class="settingsRestriction">Somente o administrador pode alterar.</span>';
  return `<section class="addOnSettingsCard"><div class="addOnSettingsHead"><div><span class="overline">VALORES GLOBAIS</span><h2>Adicionais do catálogo</h2><p>Cadastre uma vez. Os mesmos valores serão usados em todos os produtos configurados.</p></div>${editButton}</div><div class="addOnValueGrid"><article><span>Adicionar portão social</span><strong>${configuredMoneyLabel(state.empresa.adicionalPortaoSocial)}</strong><small>Somente nos portões que permitirem o adicional.</small></article><article><span>Trocar pela fechadura tetra</span><strong>${configuredMoneyLabel(state.empresa.adicionalFechaduraTetra)}</strong><small>Mesmo valor para portas e portões.</small></article></div><div class="settingsNote">Promoções alteram somente o valor do produto. Os adicionais permanecem com o valor integral.</div></section>`;
}
function openAddOnSettings(){
  if(!canManageSettings())return toast('Somente o administrador pode alterar os valores dos adicionais.');
  modal(`<div class="modalHead"><strong>Valores dos adicionais</strong><button class="iconBtn" id="closeSettingsBtn" aria-label="Fechar">×</button></div><div class="modalBody"><div class="formGrid"><label class="field"><span>Adicionar portão social</span><input id="socialAddOnPrice" type="number" min="0" step="0.01" value="${configuredMoney(state.empresa.adicionalPortaoSocial)??''}" placeholder="0,00"><small class="help">Valor único para todos os portões.</small></label><label class="field"><span>Trocar pela fechadura tetra</span><input id="tetraAddOnPrice" type="number" min="0" step="0.01" value="${configuredMoney(state.empresa.adicionalFechaduraTetra)??''}" placeholder="0,00"><small class="help">Mesmo acréscimo em portas e portões.</small></label></div><div class="notice"><strong>Importante:</strong> deixe um campo vazio somente se não quiser oferecer aquele adicional no catálogo.</div></div><div class="modalFoot"><button class="btn" id="cancelSettingsBtn">Cancelar</button><button class="btn primary" id="saveSettingsBtn">Salvar valores</button></div>`);
  $('#closeSettingsBtn').onclick=closeModal;
  $('#cancelSettingsBtn').onclick=closeModal;
  $('#saveSettingsBtn').onclick=saveAddOnSettings;
}
async function saveAddOnSettings(){
  const socialRaw=$('#socialAddOnPrice').value.trim();
  const tetraRaw=$('#tetraAddOnPrice').value.trim();
  const social=socialRaw===''?'':Number(socialRaw);
  const tetra=tetraRaw===''?'':Number(tetraRaw);
  if(social!==''&&(!Number.isFinite(social)||!(social>0)))return toast('Informe um valor válido para o portão social ou deixe o campo vazio.');
  if(tetra!==''&&(!Number.isFinite(tetra)||!(tetra>0)))return toast('Informe um valor válido para a fechadura tetra ou deixe o campo vazio.');
  const nextCompany={...state.empresa,adicionalPortaoSocial:social,adicionalFechaduraTetra:tetra};
  try{
    const response=await api('state',{method:'PUT',body:JSON.stringify({state:{empresa:nextCompany},audit:{action:'Valores dos adicionais alterados',detail:`Portão social: ${social===''?'não configurado':brl(social)} · Fechadura tetra: ${tetra===''?'não configurada':brl(tetra)}`,collection:'empresa'},version:stateVersion})});
    state.empresa={...nextCompany,...(response.state?.empresa||{})};
    state.produtos=Array.isArray(response.state?.produtos)?response.state.produtos:state.produtos;
    stateVersion=response.version||stateVersion;
    closeModal();renderProducts();toast('Valores dos adicionais atualizados.');
  }catch(error){
    toast(error.message);
    if(error.code==='STATE_CONFLICT'){
      const fresh=await api('state');
      state={empresa:{...state.empresa,...(fresh.state?.empresa||{})},produtos:Array.isArray(fresh.state?.produtos)?fresh.state.produtos:[]};
      stateVersion=fresh.version||'';closeModal();renderProducts();
    }
  }
}
function renderCategories(){
  const items=categories();
  $('#view-categorias').innerHTML=`<div class="sectionCard"><div class="sectionTools"><div><h2>Categorias do catálogo</h2><p>As categorias aparecem no cadastro de produtos e nos filtros do site quando houver produtos publicados.</p></div><button class="btn primary" id="newCategoryBtn">+ Cadastrar categoria</button></div><div class="tableWrap"><table><thead><tr><th>Categoria</th><th>Nome no site</th><th>Produtos</th><th>Ações</th></tr></thead><tbody>${items.map((c,i)=>{const count=state.produtos.filter(p=>p.categoria===c.nome).length;return `<tr><td><strong>${esc(c.nome)}</strong></td><td>${esc(c.rotulo)}</td><td>${state.produtos.filter(p=>p.categoria===c.nome&&!p.arquivado).length}</td><td><div class="actions"><button class="btn small" data-category-edit="${i}">Editar</button>${i>=3&&!count?`<button class="btn small danger" data-category-remove="${i}">Excluir</button>`:''}</div></td></tr>`}).join('')}</tbody></table></div></div>`;
  $('#newCategoryBtn').onclick=()=>openCategoryEditor();
  $$('[data-category-edit]').forEach(b=>b.onclick=()=>openCategoryEditor(Number(b.dataset.categoryEdit)));
  $$('[data-category-remove]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.categoryRemove);if(confirm('Excluir esta categoria sem produtos vinculados?'))saveCategories(items.filter((_,j)=>i!==j));});
}
function openCategoryEditor(index=-1){
  if(index<0&&categories().length>=100)return toast('Limite de 100 categorias atingido.');
  const item=categories()[index];
  modal(`<div class="modalHead"><strong>${item?'Editar categoria':'Cadastrar categoria'}</strong><button class="iconBtn" id="closeCategory">×</button></div><div class="modalBody"><label class="field"><span>Nome da categoria (singular)</span><input id="categoryName" maxlength="60" value="${esc(item?.nome||'')}" placeholder="Ex.: Churrasqueira" ${item?'disabled':''}></label><label class="field"><span>Nome exibido no site</span><input id="categoryLabel" maxlength="60" value="${esc(item?.rotulo||'')}" placeholder="Ex.: Churrasqueiras"></label><small class="help">O nome interno permanece fixo para preservar o vínculo dos produtos. O nome exibido pode ser alterado.</small></div><div class="modalFoot"><button class="btn" id="cancelCategory">Cancelar</button><button class="btn primary" id="saveCategory">Salvar categoria</button></div>`);
  $('#closeCategory').onclick=closeModal;$('#cancelCategory').onclick=closeModal;
  $('#saveCategory').onclick=()=>{const nome=$('#categoryName').value.trim(),rotulo=$('#categoryLabel').value.trim()||nome;const valid=/^[\p{L}\p{N}][\p{L}\p{N} .&()\/-]*$/u;const key=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();if(!valid.test(nome)||!valid.test(rotulo))return toast('Informe um nome válido para a categoria.');const list=categories().map(c=>({...c}));if(list.some((c,i)=>i!==index&&(key(c.nome)===key(nome)||key(c.rotulo)===key(rotulo))))return toast('Já existe uma categoria com esse nome.');if(index>=0)list[index]={...list[index],rotulo};else list.push({nome,rotulo,prefixo:'CAT'});saveCategories(list);};
}
async function saveCategories(list){
  if(!canManageSettings())return toast('Acesso restrito ao administrador.');
  const button=$('#saveCategory');if(button)button.disabled=true;
  try{const response=await api('state',{method:'PUT',body:JSON.stringify({state:{empresa:{categorias:list}},version:stateVersion,audit:{action:'Categorias atualizadas',collection:'empresa',detail:'Catálogo'}})});state.empresa=response.state.empresa;state.produtos=response.state.produtos;stateVersion=response.version;closeModal();renderCategories();toast('Categorias atualizadas.');}
  catch(error){if(error.code==='STATE_CONFLICT'){const fresh=await api('state');state.empresa=fresh.state.empresa;state.produtos=fresh.state.produtos;stateVersion=fresh.version;closeModal();renderCategories();}toast(error.message);}
  finally{if(button)button.disabled=false;}
}

function renderProducts(){
  const products=state.produtos.filter(product=>!product.arquivado).sort((a,b)=>(Number(a.ordem)||999)-(Number(b.ordem)||999));
  const content=products.length?`<div class="tableWrap"><table><thead><tr><th>Produto</th><th>Descrição</th><th>Valor</th><th>Publicação</th><th>Ações</th></tr></thead><tbody>${products.map(product=>`<tr><td><div class="productCell">${productThumb(product)}<div><span class="code">${esc(product.codigo||'Sem código')}</span><span class="category">${esc(product.categoria||'Produto')}</span>${productFeatureSummary(product)}</div></div></td><td>${esc(product.descricaoPublica||product.descricao||'—')}</td><td>${productValueMarkup(product)}${product.promocaoAtiva?`<div><span class="pill promo">Promoção${product.freteGratisCuiaba?' + frete Cuiabá':''}</span></div>`:''}${product.natalAtiva?'<div><span class="pill bf-tag">Feirão de Natal</span></div>':''}</td><td><span class="pill ${product.siteAtivo!==false?'live':''}">${product.siteAtivo!==false?'No site':'Oculto'}</span></td><td><div class="actions"><button class="btn small" data-share-product="${esc(product.codigo||'')}">Copiar link</button><button class="btn small" data-edit-product="${esc(product.id)}">Editar</button><button class="btn small danger" data-archive-product="${esc(product.id)}">Apagar</button></div></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty"><strong>Nenhum produto cadastrado</strong>Cadastre o primeiro portão, porta ou lixeira para publicar no site.</div>';
  $('#view-produtos').innerHTML=`${addOnSettingsMarkup()}<div class="sectionCard"><div class="sectionTools"><div><h2>Catálogo</h2><p>Os códigos são gerados automaticamente e não voltam a ser usados.</p></div><div class="actions">${canManageUsers()?'<button class="btn small" id="relinkPhotosBtn">Restaurar vínculos das fotos</button>':''}<button class="btn primary" id="newProductBtn">+ Cadastrar produto</button></div></div>${content}</div>`;
  if($('#editAddOnSettingsBtn'))$('#editAddOnSettingsBtn').onclick=openAddOnSettings;
  $('#newProductBtn').onclick=()=>openProductEditor();
  if($('#relinkPhotosBtn'))$('#relinkPhotosBtn').onclick=relinkLegacyPhotos;
  $$('[data-share-product]').forEach(button=>button.onclick=()=>copyProductLink(button.dataset.shareProduct));
  $$('[data-edit-product]').forEach(button=>button.onclick=()=>openProductEditor(button.dataset.editProduct));
  $$('[data-archive-product]').forEach(button=>button.onclick=()=>archiveProduct(button.dataset.archiveProduct));
}
// Depois de copiar as fotos antigas com os nomes originais para o GitHub,
// troca somente links cuja imagem já está publicada no Pages.
async function relinkLegacyPhotos(){
  if(!canManageUsers())return;
  if(!confirm('Verificar fotos antigas já publicadas no GitHub? Somente vínculos confirmados serão alterados; os demais produtos permanecerão intactos.'))return;
  const button=$('#relinkPhotosBtn');button.disabled=true;
  const checked=new Map();let changed=0;
  async function relink(value){
    if(typeof value!=='string')return value;
    const match=value.match(/^\/api\/media\/public\/([a-zA-Z0-9][a-zA-Z0-9._-]{0,180}\.(?:jpe?g|png|webp))$/i);
    if(!match)return value;
    const next=`/fotos-produtos/${match[1]}`;
    if(!checked.has(next)){
      let valid=false;
      try{const response=await fetch(next,{method:'HEAD',cache:'no-store'});valid=response.ok&&!response.redirected&&['image/jpeg','image/png','image/webp'].includes((response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase())}catch{}
      checked.set(next,valid);
    }
    if(checked.get(next)){changed++;return next}
    return value;
  }
  try{
    const fresh=await api('state');const products=fresh.state?.produtos||[];
    if(!fresh.version)throw new Error('Não foi possível confirmar a versão do banco.');
    const updated=[];
    for(let i=0;i<products.length;i++){
      const product={...products[i]};
      if(button.isConnected)button.textContent=`Verificando ${i+1}/${products.length}...`;
      if(product.imagem)product.imagem=await relink(product.imagem);
      if(Array.isArray(product.galeria)){
        const gallery=[];for(const item of product.galeria){
          if(typeof item==='string')gallery.push(await relink(item));
          else if(item&&typeof item==='object'){const copy={...item};if(copy.url)copy.url=await relink(copy.url);if(copy.imagem)copy.imagem=await relink(copy.imagem);gallery.push(copy)}else gallery.push(item);
        }product.galeria=gallery;
      }
      updated.push(product);
    }
    if(!changed){toast('Nenhuma foto antiga confirmada. Confira a publicação do Cloudflare.');return;}
    const result=await api('state',{method:'PUT',body:JSON.stringify({state:{produtos:updated},version:fresh.version,audit:{action:'Vínculos de fotos restaurados',detail:`${changed} vínculos confirmados`}})});
    state.produtos=result.state?.produtos||updated;stateVersion=result.version;
    if(currentView==='produtos')renderProducts();toast(`${changed} vínculos restaurados.`);
  }catch(error){toast(error.message)}finally{if(button.isConnected){button.disabled=false;button.textContent='Restaurar vínculos das fotos'}}
}
function publicSiteOrigin(){
  const current=new URL(window.location.href);
  if(current.hostname.startsWith('painel.'))current.hostname=current.hostname.slice(7);
  return current.origin;
}
async function copyProductLink(code){
  const link=new URL(`/?produto=${encodeURIComponent(code)}`,publicSiteOrigin()).href;
  try{await navigator.clipboard.writeText(link);toast('Link individual copiado.')}catch{window.prompt('Copie o link do produto:',link)}
}
function nextProductCode(category){
  const prefix=categories().find(c=>c.nome===category)?.prefixo||'CAT';
  const regex=new RegExp(`^${prefix}-(\\d+)$`,'i');
  const max=state.produtos.reduce((highest,product)=>{const match=String(product.codigo||'').match(regex);return match?Math.max(highest,Number(match[1])||0):highest},0);
  return `${prefix}-${String(max+1).padStart(4,'0')}`;
}
function openProductEditor(productId=''){
  const existing=state.produtos.find(product=>product.id===productId);
  const product=existing||{id:uid('prd'),categoria:'Portão',codigo:nextProductCode('Portão'),imagem:'',descricaoPublica:'',preco:'',promocaoAtiva:false,precoPromocional:'',freteGratisCuiaba:false,natalAtiva:false,precoNatal:'',siteAtivo:true,temPortaoSocial:false,permiteAdicionarPortaoSocial:true,tipoFechadura:''};
  const image=product.imagem?`<img src="${esc(product.imagem)}" alt="Imagem do produto">`:'A imagem aparecerá aqui';
  const doorLock=product.categoria==='Porta'?product.tipoFechadura||'':'';
  const gateLock=product.temPortaoSocial&&product.tipoFechadura?product.tipoFechadura:'normal';
  modal(`<div class="modalHead"><strong>${existing?'Editar produto':'Cadastrar produto'}</strong><button class="iconBtn" id="closeEditorBtn" aria-label="Fechar">×</button></div><div class="modalBody"><div class="formGrid"><label class="field"><span>Categoria</span><select id="pCategory" ${existing?'disabled':''}>${categories().map(c=>`<option value="${esc(c.nome)}" ${product.categoria===c.nome?'selected':''}>${esc(c.rotulo)}</option>`).join('')}</select></label><label class="field"><span>Código automático</span><input id="pCode" value="${esc(product.codigo||nextProductCode(product.categoria||'Portão'))}" disabled><small class="help">O código não pode ser alterado e nunca será reutilizado.</small></label><div class="field full"><span>Foto do produto</span><div class="imageEditor"><div class="imagePreview" id="imagePreview">${image}</div><div><input id="pImage" type="file" accept="image/jpeg,image/png,image/webp"><input id="pImageUrl" type="hidden" value="${esc(product.imagem||'')}"><div class="uploadStatus" id="uploadStatus">JPG, PNG ou WebP. A foto será otimizada automaticamente.</div></div></div></div><label class="field full"><span>Descrição que aparecerá no site</span><textarea id="pDescription" maxlength="500" placeholder="Descreva somente o que o cliente precisa saber sobre este produto.">${esc(product.descricaoPublica||product.descricao||'')}</textarea></label><label class="field"><span>Valor</span><input id="pPrice" type="number" min="0" step="0.01" value="${Number(product.preco)>0?Number(product.preco):''}" placeholder="Deixe vazio para orçamento"><small class="help">Se ficar vazio, o site mostrará “Solicite orçamento”.</small></label><div class="switchRow"><input id="pVisible" type="checkbox" ${product.siteAtivo!==false?'checked':''}><label for="pVisible"><strong>Exibir no site</strong><small>Desmarque para manter o cadastro oculto.</small></label></div><section class="productConfiguration field full" id="gateConfiguration"><div class="productConfigurationHead"><strong>Portão social e fechadura</strong><small>Defina o que já faz parte deste portão e o que pode ser acrescentado.</small></div><div class="switchRow"><input id="pHasSocialGate" type="checkbox" ${product.temPortaoSocial?'checked':''}><label for="pHasSocialGate"><strong>Este portão já possui portão social</strong><small>Marque quando o portão social já estiver incluído no valor do produto.</small></label></div><div class="switchRow" id="allowSocialGateRow"><input id="pAllowSocialGate" type="checkbox" ${product.permiteAdicionarPortaoSocial?'checked':''}><label for="pAllowSocialGate"><strong>Permitir portão social como adicional</strong><small>O catálogo usará o valor global de ${esc(configuredMoneyLabel(state.empresa.adicionalPortaoSocial))}.</small></label></div><label class="field" id="gateLockTypeField"><span>Fechadura incluída no portão social</span><select id="pGateLockType"><option value="normal" ${gateLock==='normal'?'selected':''}>Normal</option><option value="tetra" ${gateLock==='tetra'?'selected':''}>Tetra</option></select><small class="help">Se for normal, o cliente poderá trocar pela tetra pelo acréscimo global.</small></label></section><section class="productConfiguration field full" id="doorConfiguration"><div class="productConfigurationHead"><strong>Fechadura da porta</strong><small>Informe a fechadura que já está incluída no valor do produto.</small></div><label class="field"><span>Tipo de fechadura incluída</span><select id="pDoorLockType"><option value="" ${doorLock===''?'selected':''}>Não configurada</option><option value="normal" ${doorLock==='normal'?'selected':''}>Normal</option><option value="tetra" ${doorLock==='tetra'?'selected':''}>Tetra</option></select><small class="help">Com fechadura normal, o catálogo oferecerá a troca pela tetra por ${esc(configuredMoneyLabel(state.empresa.adicionalFechaduraTetra))}.</small></label></section><div class="switchRow field full"><input id="pPromotion" type="checkbox" ${product.promocaoAtiva?'checked':''}><label for="pPromotion"><strong>Produto em promoção</strong><small>Ative para informar um valor promocional.</small></label></div><div class="promoOptions" id="promotionOptions" ${product.promocaoAtiva?'':'hidden'}><label class="field"><span>Valor da promoção</span><input id="pPromoPrice" type="number" min="0" step="0.01" value="${Number(product.precoPromocional)>0?Number(product.precoPromocional):''}" placeholder="0,00"></label><div class="switchRow"><input id="pFreeCuiaba" type="checkbox" ${product.promocaoAtiva&&product.freteGratisCuiaba?'checked':''}><label for="pFreeCuiaba"><strong>Frete grátis para Cuiabá</strong><small>Vale somente para esta promoção. Se não marcar, Cuiabá continua R$ 100,00.</small></label></div></div><section class="bfConfiguration field full" id="bfConfiguration"><div class="productConfigurationHead"><strong>FEIRÃO DE NATAL — CAMPANHA</strong><small>Selecione produtos de qualquer categoria. O preço de campanha não altera a promoção normal do catálogo.</small></div><div class="switchRow"><input id="pBlackFriday" type="checkbox" ${product.natalAtiva?'checked':''}><label for="pBlackFriday"><strong>Incluir este produto na Feirão de Natal</strong><small>Exibir na landing page promocional quando o produto estiver visível no site.</small></label></div><label class="field" id="bfPriceRow"><span>Preço na Feirão de Natal (R$)</span><input id="pBlackFridayPrice" type="number" min="0.01" step="0.01" value="${Number(product.precoNatal)>0?Number(product.precoNatal):''}" placeholder="Ex.: 2699.90"><small class="help">Precisa ser menor que o preço normal. Não interfere no preço promocional do catálogo principal.</small></label><small class="help">A participação pode ser desativada sem apagar este preço do cadastro.</small></section></div></div><div class="modalFoot"><button class="btn" id="cancelProductBtn">Cancelar</button><button class="btn primary" id="saveProductBtn">Salvar produto</button></div>`);
  $('#closeEditorBtn').onclick=closeModal;$('#cancelProductBtn').onclick=closeModal;
  $('#pCategory').onchange=()=>{$('#pCode').value=nextProductCode($('#pCategory').value);updateProductConfiguration(!existing)};
  $('#pHasSocialGate').onchange=()=>updateProductConfiguration(false);
  $('#pPromotion').onchange=togglePromotionOptions;
  $('#pBlackFriday').onchange=toggleBlackFridayOptions;
  $('#pImage').onchange=uploadProductImage;
  $('#saveProductBtn').onclick=()=>saveProduct(product.id,Boolean(existing));
  updateProductConfiguration(!existing);
  toggleBlackFridayOptions();
}
function updateProductConfiguration(initializeNewDoor=false){
  const category=$('#pCategory')?.value||'';
  const gate=$('#gateConfiguration'),door=$('#doorConfiguration');
  if(gate)gate.hidden=category!=='Portão';
  if(door)door.hidden=category!=='Porta';
  toggleBlackFridayOptions();
  const hasSocial=Boolean($('#pHasSocialGate')?.checked);
  if($('#allowSocialGateRow'))$('#allowSocialGateRow').hidden=hasSocial;
  if($('#gateLockTypeField'))$('#gateLockTypeField').hidden=!hasSocial;
  if(initializeNewDoor&&category==='Porta'&&$('#pDoorLockType')&&!$('#pDoorLockType').value)$('#pDoorLockType').value='normal';
}
function toggleBlackFridayOptions(){
  const box=$('#bfConfiguration');if(box)box.hidden=false;
  const active=Boolean($('#pBlackFriday')?.checked);
  const row=$('#bfPriceRow');if(row)row.hidden=!active;
}
function togglePromotionOptions(){
  const active=$('#pPromotion').checked;
  $('#promotionOptions').hidden=!active;
  if(!active){$('#pFreeCuiaba').checked=false;$('#pFreeCuiaba').disabled=true}else $('#pFreeCuiaba').disabled=false;
}
async function optimizeProductPhoto(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Selecione uma foto JPG, PNG ou WebP.');
  if(file.size>20*1024*1024)throw new Error('Selecione uma foto original de até 20 MB.');
  const source=URL.createObjectURL(file);
  try{
    const image=new Image();image.src=source;await image.decode();
    if(!image.naturalWidth||!image.naturalHeight)throw new Error('Imagem inválida.');
    const canvas=document.createElement('canvas');const ctx=canvas.getContext('2d');
    for(const limit of [1200,1000,800,640]){
      const scale=Math.min(1,limit/Math.max(image.naturalWidth,image.naturalHeight));
      canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      for(const quality of [0.84,0.72,0.60]){
        let blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',quality));
        if(!blob||blob.type!=='image/webp')blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
        if(blob&&['image/webp','image/jpeg'].includes(blob.type)&&blob.size<=600*1024)return new File([blob],blob.type==='image/webp'?'produto.webp':'produto.jpg',{type:blob.type});
      }
    }
    throw new Error('Não foi possível reduzir esta foto para 600 KB. Escolha outra imagem.');
  }finally{URL.revokeObjectURL(source)}
}
let productPhotoPreviewUrl='';
// Convertemos o arquivo otimizado fora do Worker: o plano Free limita CPU a 10 ms.
function browserPhotoBase64(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>{
      const result=String(reader.result||'');
      const comma=result.indexOf(',');
      if(comma<0)return reject(new Error('Não foi possível preparar a foto.'));
      resolve(result.slice(comma+1));
    };
    reader.onerror=()=>reject(new Error('Não foi possível ler a foto escolhida.'));
    reader.readAsDataURL(file);
  });
}
async function uploadProductImage(event){
  const input=event.target,file=input.files?.[0];if(!file)return;
  const status=$('#uploadStatus'),save=$('#saveProductBtn'),urlField=$('#pImageUrl'),preview=$('#imagePreview');
  status.textContent='Otimizando imagem...';input.disabled=true;save.disabled=true;
  try{
    const optimized=await optimizeProductPhoto(file);
    if(!input.isConnected)return;
    status.textContent='Enviando foto ao GitHub...';
    const contentBase64=await browserPhotoBase64(optimized);
    if(!input.isConnected)return;
    const result=await api('upload/public-photo',{method:'POST',body:JSON.stringify({
      contentBase64,type:optimized.type,size:optimized.size,name:file.name
    })});
    if(!input.isConnected)return;
    if(productPhotoPreviewUrl)URL.revokeObjectURL(productPhotoPreviewUrl);
    productPhotoPreviewUrl=URL.createObjectURL(optimized);
    urlField.value=result.url;preview.innerHTML=`<img src="${esc(productPhotoPreviewUrl)}" alt="Imagem do produto">`;
    status.textContent='Foto gravada no GitHub. Salve o produto. A imagem ficará pública após a publicação automática do Cloudflare.';
  }catch(error){if(input.isConnected){status.textContent=error.message;toast(error.message);input.value=''}}finally{if(input.isConnected){input.disabled=false;save.disabled=false}}
}
async function saveProduct(productId,exists){
  const category=$('#pCategory').value;
  const code=$('#pCode').value||nextProductCode(category);
  const description=$('#pDescription').value.trim();
  const image=$('#pImageUrl').value.trim();
  const priceRaw=$('#pPrice').value.trim();
  const price=priceRaw===''?'':Number(priceRaw);
  const promotion=$('#pPromotion').checked;
  const promoRaw=$('#pPromoPrice').value.trim();
  const promoPrice=promotion&&promoRaw!==''?Number(promoRaw):'';
  const blackFriday=$('#pBlackFriday').checked;
  const blackFridayRaw=$('#pBlackFridayPrice').value.trim();
  const blackFridayPrice=blackFridayRaw!==''?Number(blackFridayRaw):'';
  const hasSocialGate=category==='Portão'&&$('#pHasSocialGate').checked;
  const allowsSocialGate=category==='Portão'&&!hasSocialGate&&$('#pAllowSocialGate').checked;
  const lockType=category==='Porta'?$('#pDoorLockType').value:hasSocialGate?$('#pGateLockType').value:'';
  if(!description)return toast('Informe a descrição que aparecerá no site.');
  if(!image)return toast('Envie a foto do produto.');
  if(price!==''&&price<=0)return toast('Informe um valor maior que zero ou deixe o campo vazio.');
  if(promotion&&(price===''||!(promoPrice>0)||promoPrice>=price))return toast('Na promoção, informe um valor promocional menor que o valor normal.');
  if(blackFriday&&(price===''||!(blackFridayPrice>0)||blackFridayPrice>=price))return toast('Para Feirão de Natal, informe um preço menor que o valor normal do produto.');
  const current=state.produtos.find(product=>product.id===productId)||{};
  const product={...current,id:productId,categoria:category,codigo:code,nome:`${category} ${code}`,imagem:image,descricao:description,descricaoPublica:description,preco:price,promocaoAtiva:promotion,precoPromocional:promotion?promoPrice:'',freteGratisCuiaba:Boolean(promotion&&$('#pFreeCuiaba').checked),natalAtiva:blackFriday,precoNatal:blackFridayPrice,temPortaoSocial:hasSocialGate,permiteAdicionarPortaoSocial:allowsSocialGate,tipoFechadura:lockType,siteAtivo:$('#pVisible').checked,arquivado:false,status:'ativo',ordem:Number(current.ordem)||state.produtos.length+1,updatedAt:new Date().toISOString()};
  if(exists)state.produtos[state.produtos.findIndex(item=>item.id===productId)]=product;else state.produtos.push({...product,createdAt:new Date().toISOString()});
  try{await persistProducts({action:exists?'Produto alterado':'Produto cadastrado',detail:`${code} · ${category}`,collection:'produtos',entityId:productId});closeModal();renderProducts();toast('Produto salvo e catálogo atualizado.')}catch{}
}
async function persistProducts(audit){
  try{
    const response=await api('state',{method:'PUT',body:JSON.stringify({state:{produtos:state.produtos},audit,version:stateVersion})});
    state.produtos=Array.isArray(response.state?.produtos)?response.state.produtos:state.produtos;stateVersion=response.version||stateVersion;
  }catch(error){
    toast(error.message);
    if(error.code==='STATE_CONFLICT'){
      const fresh=await api('state');state.empresa={...state.empresa,...fresh.state?.empresa};state.produtos=Array.isArray(fresh.state?.produtos)?fresh.state.produtos:[];stateVersion=fresh.version||'';renderProducts();
    }
    throw error;
  }
}
async function archiveProduct(productId){
  const product=state.produtos.find(item=>item.id===productId);if(!product)return;
  if(!confirm(`Apagar ${product.codigo||'este produto'} do painel e do site? O código ficará reservado e não será reutilizado.`))return;
  product.arquivado=true;product.siteAtivo=false;product.updatedAt=new Date().toISOString();
  try{await persistProducts({action:'Produto arquivado',detail:product.codigo||productId,collection:'produtos',entityId:productId});renderProducts();toast('Produto apagado. O código continua reservado.')}catch{}
}

function bfMetricCards(periodLabel){
  return `${metricCard('Visitas hoje',metrics.bfToday,'Acessos à página Black Friday')}${metricCard('Visitas na semana',metrics.bfWeek,'Últimos 7 dias')}${metricCard('Visitas no mês',metrics.bfMonth,'Mês atual')}${metricCard('Visitas no período',metrics.bfPeriod,periodLabel)}${metricCard('Total de visitas',metrics.bfTotal,'Todos os acessos registrados')}${metricCard('Cliques no WhatsApp',metrics.bfWhatsappClicks,'No período selecionado','whatsapp')}`;
}
function natalMetricCards(periodLabel){
  return `${metricCard('Visitas hoje',metrics.natalToday,'Acessos à página Feirão de Natal')}${metricCard('Visitas na semana',metrics.natalWeek,'Últimos 7 dias')}${metricCard('Visitas no mês',metrics.natalMonth,'Mês atual')}${metricCard('Visitas no período',metrics.natalPeriod,periodLabel)}${metricCard('Total de visitas',metrics.natalTotal,'Todos os acessos registrados')}${metricCard('Cliques no WhatsApp',metrics.natalWhatsappClicks,'No período selecionado','whatsapp')}`;
}
function renderBlackFriday(){
  const target=$('#view-blackFriday');if(!target)return;
  const products=state.produtos.filter(p=>!p.arquivado).sort((a,b)=>(Number(a.ordem)||999)-(Number(b.ordem)||999));
  const selected=products.filter(p=>p.natalAtiva).length;
  const periodLabel=metricsFilter.from&&metricsFilter.to?`De ${metricsFilter.from.split('-').reverse().join('/')} até ${metricsFilter.to.split('-').reverse().join('/')}`:'Todos os registros, quando não houver filtro';
  const list=products.length?`<div class="bf-product-list">${products.map(p=>{
    const blocked=p.siteAtivo===false||p.status==='indisponivel';
    const price=Number(p.preco);
    const campaign=Number(p.precoNatal);
    return `<article class="bf-product" data-bf-product="${esc(p.id)}"><div class="bf-product-main">${productThumb(p)}<div><strong>${esc(p.codigo||p.nome)}</strong><span>${esc(p.categoria)} · ${esc(p.descricaoPublica||p.descricao||'')}</span><small>Preço normal: ${price>0?brl(price):'não cadastrado'}</small>${blocked?'<small class="bf-warning">Produto oculto/indisponível no site: não aparecerá na campanha.</small>':''}</div></div><label class="bf-toggle"><input type="checkbox" data-bf-active ${p.natalAtiva?'checked':''}><span>Participar do Feirão de Natal</span></label><label class="bf-price">Preço Feirão de Natal (R$)<input type="number" data-bf-price min="0.01" step="0.01" value="${campaign>0?campaign:''}" placeholder="Valor da oferta"></label></article>`;
  }).join('')}</div>`:'<div class="empty"><strong>Nenhum produto cadastrado</strong>Cadastre os produtos na seção Produtos antes de selecionar a campanha.</div>';
  const campaignActive=state.empresa.natalPaginaAtiva===true;
  const bfDeadline=state.empresa.natalEncerramento||'';
  const autoClose=state.empresa.natalEncerrarAutomaticamente===true;
  const countdownOn=state.empresa.natalContadorAtivo!==false;
  const expired=autoClose&&(!bfDeadline||Date.now()>=Date.parse(bfDeadline+'-04:00'));
  const publicActive=campaignActive&&!expired;
  const permission=canManageSettings();
  const campaignControls=`<section class="bf-activation" aria-label="Ativar ou encerrar a página do Feirão de Natal"><div class="bf-activation-copy"><span class="overline">CONTROLE DA PÁGINA</span><h2>Publicação do Feirão de Natal</h2><p>Ao desligar, a página oculta os produtos, mostra "Campanha encerrada" e o botão de Feirão de Natal desaparece do site principal. Nenhum produto, preço ou acesso histórico é apagado.</p><strong class="bf-campaign-status ${publicActive?'is-on':'is-off'}">${publicActive?'● Página disponível ao público':expired&&campaignActive?'● Encerrada pelo prazo programado':'● Feirão de Natal encerrado / página desativada'}</strong></div><div class="bf-activation-actions"><label class="bf-campaign-toggle"><input type="checkbox" id="bfPageActive" ${campaignActive?'checked':''} ${permission?'':'disabled'}><span>Publicar página do Feirão de Natal</span></label><label class="bf-campaign-toggle"><input type="checkbox" id="bfCountdownEnabled" ${countdownOn?'checked':''} ${permission?'':'disabled'}><span>Exibir contador regressivo</span></label><label class="field"><span>Data e hora de encerramento (MT)</span><input type="datetime-local" id="bfDeadline" value="${esc(bfDeadline)}" ${permission?'':'disabled'}></label><small>Horário de Mato Grosso (UTC−4). Defina a data oficial do feirão. Sem data, deixe o encerramento automático desligado.</small><label class="bf-campaign-toggle"><input type="checkbox" id="bfAutoClose" ${autoClose?'checked':''} ${permission?'':'disabled'}><span>Encerrar automaticamente ao zerar</span></label><button class="btn primary" type="button" id="bfSavePageStatus" ${permission?'':'disabled'}>Salvar situação e prazo</button>${permission?'':'<small>Somente administradores podem ativar ou desativar a campanha.</small>'}</div></section>`;
  target.innerHTML=campaignControls+`<section class="bf-head"><div><span class="overline">CAMPANHA PROMOCIONAL</span><h2>Feirão de Natal Universal</h2><p>Os produtos selecionados são exibidos automaticamente em <a href="/feirao-de-natal/" target="_blank" rel="noopener noreferrer">/feirao-de-natal/</a>, utilizando o cadastro e as imagens atuais.</p></div><div class="bf-selected"><strong>${selected}</strong><span>Produtos selecionados</span></div></section><section class="analyticsSection bf-only-analytics"><div class="analyticsSectionHead"><strong>Contador do Feirão de Natal</strong><span>Visitas da página e cliques para WhatsApp; não representa vendas ou pessoas únicas.</span></div><div class="dateFilter bf-filter"><label>De <input id="bfMetricsFrom" type="date" value="${metricsFilter.from}"></label><label>Até <input id="bfMetricsTo" type="date" value="${metricsFilter.to}"></label><button class="btn small primary" id="bfApplyMetrics">Filtrar</button><button class="btn small" id="bfClearMetrics">Limpar</button></div><div class="metricGrid">${natalMetricCards(periodLabel)}</div></section><section class="sectionCard"><div class="sectionTools"><div><h2>Produtos participantes</h2><p>Marque qualquer produto com preço válido. Promoções normais continuam independentes.</p></div><button class="btn primary" id="saveBlackFridayBtn">Salvar Feirão de Natal</button></div>${list}<div class="bf-save-bottom"><button class="btn primary" id="saveBlackFridayBottomBtn">Salvar alterações da campanha</button></div></section>`;
  const apply=()=>{const from=$('#bfMetricsFrom').value,to=$('#bfMetricsTo').value;if((from&&!to)||(!from&&to)||from>to){toast('Informe um período válido.');return}metricsFilter={from,to};loadMetrics()};
  $('#bfApplyMetrics').onclick=apply;
  $('#bfClearMetrics').onclick=()=>{metricsFilter={from:'',to:''};loadMetrics()};
  $('#bfSavePageStatus').onclick=saveBlackFridayPageStatus;
  $('#saveBlackFridayBtn').onclick=saveBlackFridaySelection;
  $('#saveBlackFridayBottomBtn').onclick=saveBlackFridaySelection;
}
async function saveBlackFridayPageStatus(){
  if(!canManageSettings())return toast('Somente administradores podem desligar a campanha.');
  const desired=Boolean($('#bfPageActive')?.checked);
  const current=state.empresa.natalPaginaAtiva===true;
  const deadline=$('#bfDeadline').value;
  const deadlineMs=Date.parse(deadline+'-04:00');
  const countdown=$('#bfCountdownEnabled').checked;
  const auto=$('#bfAutoClose').checked;
  if((auto&&!deadline)||(deadline&&(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(deadline)||!Number.isFinite(deadlineMs)||new Date(deadlineMs-14400000).toISOString().slice(0,16)!==deadline)))return toast('Informe uma data e hora válidas.');
  if(desired===current&&deadline===(state.empresa.natalEncerramento||'')&&countdown===(state.empresa.natalContadorAtivo!==false)&&auto===(state.empresa.natalEncerrarAutomaticamente===true))return toast('A configuração já está salva.');
  if(desired&&auto&&deadlineMs<=Date.now()&&!window.confirm('O prazo informado já passou. A campanha permanecerá encerrada. Salvar mesmo assim?'))return;
  if(!desired && current && !window.confirm('Encerrar o Feirão de Natal agora? O link mostrará CAMPANHA ENCERRADA e os botões da campanha ficarão ocultos no site principal. Os dados serão preservados.')){
    $('#bfPageActive').checked=current;return;
  }
  const button=$('#bfSavePageStatus');button.disabled=true;
  const nextCompany={...state.empresa,natalPaginaAtiva:desired,natalEncerramento:deadline,natalContadorAtivo:countdown,natalEncerrarAutomaticamente:auto};
  try{
    const response=await api('state',{method:'PUT',body:JSON.stringify({
      state:{empresa:nextCompany},
      audit:{action:'Configuração Feirão de Natal atualizada',detail:`Página ${desired?'habilitada':'desabilitada'} · prazo MT: ${deadline} · contador: ${countdown?'sim':'não'} · automático: ${auto?'sim':'não'}`,collection:'empresa'},
      version:stateVersion
    })});
    state.empresa={...nextCompany,...(response.state?.empresa||{})};
    state.produtos=Array.isArray(response.state?.produtos)?response.state.produtos:state.produtos;
    stateVersion=response.version||stateVersion;
    renderBlackFriday();toast(!desired||(auto&&deadlineMs<=Date.now())?'Feirão de Natal encerrado. Histórico preservado.':'Configuração e prazo do Feirão de Natal salvos.');
  }catch(error){
    toast(error.message);
    if(error.code==='STATE_CONFLICT'){
      try{const fresh=await api('state');state.empresa={...state.empresa,...(fresh.state?.empresa||{})};state.produtos=Array.isArray(fresh.state?.produtos)?fresh.state.produtos:state.produtos;stateVersion=fresh.version||stateVersion;}catch{}
    }
    renderBlackFriday();
  }
}

async function saveBlackFridaySelection(){
  const before=state.produtos;
  const updated=before.map(p=>({...p}));
  const byId=new Map(updated.map(p=>[p.id,p]));
  let changed=0;
  for(const row of $$('[data-bf-product]')){
    const product=byId.get(row.dataset.bfProduct);if(!product)continue;
    const active=Boolean($('[data-bf-active]',row).checked);
    const raw=$('[data-bf-price]',row).value.trim();
    const offer=raw===''?'':Number(raw);
    if(raw!==''&&!(offer>0)){toast(`Informe um preço válido para ${product.codigo}.`);return}
    if(active){
      if(product.siteAtivo===false||product.status==='indisponivel'){toast(`${product.codigo}: primeiro ative a exibição do produto no site.`);return}
      if(!(Number(product.preco)>0)||!(offer>0)||offer>=Number(product.preco)){toast(`${product.codigo}: o preço do Feirão de Natal precisa ser menor que o preço normal.`);return}
      if(!product.imagem){toast(`${product.codigo}: o produto precisa ter foto.`);return}
    }
    if(Boolean(product.natalAtiva)!==active||String(product.precoNatal||'')!==String(offer||'')){
      product.natalAtiva=active;product.precoNatal=offer;product.updatedAt=new Date().toISOString();changed++;
    }
  }
  if(!changed){toast('Nenhuma alteração para salvar.');return}
  state.produtos=updated;
  const button=$('#saveBlackFridayBtn');if(button)button.disabled=true;
  try{
    await persistProducts({action:'Feirão de Natal atualizada',detail:`${changed} produto(s) alterado(s)`,collection:'produtos',entityId:''});
    renderBlackFriday();toast('Feirão de Natal salva. A landing page já utiliza os mesmos produtos.');
  }catch(error){if(error.code!=='STATE_CONFLICT')state.produtos=before;renderBlackFriday()}
}

async function loadUsers(){
  if(!canManageUsers())return;
  try{const response=await api('users');usersCache=response.users||[];renderUsers()}catch(error){toast(error.message)}
}
function renderUsers(){
  const content=usersCache.length?`<div class="tableWrap"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Status</th><th>Ações</th></tr></thead><tbody>${usersCache.map(user=>`<tr><td><strong>${esc(user.name)}</strong></td><td>${esc(user.email)}</td><td>${roleLabel(user.role)}</td><td><span class="pill ${user.active?'live':''}">${user.active?'Ativo':'Inativo'}</span>${user.mustChangePassword?'<span class="category">Senha temporária</span>':''}</td><td><div class="actions"><button class="btn small" data-edit-user="${esc(user.id)}">Editar</button><button class="btn small" data-reset-user="${esc(user.id)}">Redefinir senha</button></div></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty"><strong>Nenhum usuário encontrado</strong></div>';
  $('#view-usuarios').innerHTML=`<div class="sectionCard"><div class="sectionTools"><div><h2>Acessos individuais</h2><p>Administrador gerencia usuários e produtos. Cadastrador gerencia somente produtos.</p></div><button class="btn primary" id="newUserBtn">+ Cadastrar usuário</button></div>${content}</div>`;
  $('#newUserBtn').onclick=()=>openUserEditor();
  $$('[data-edit-user]').forEach(button=>button.onclick=()=>openUserEditor(button.dataset.editUser));
  $$('[data-reset-user]').forEach(button=>button.onclick=()=>openPasswordReset(button.dataset.resetUser));
}
function openUserEditor(userId=''){
  const existing=usersCache.find(user=>user.id===userId);
  const user=existing||{name:'',email:'',role:'cadastrador',active:true};
  modal(`<div class="modalHead"><strong>${existing?'Editar usuário':'Cadastrar usuário'}</strong><button class="iconBtn" id="closeUserBtn" aria-label="Fechar">×</button></div><div class="modalBody"><div class="formGrid"><label class="field"><span>Nome</span><input id="uName" value="${esc(user.name)}"></label><label class="field"><span>E-mail</span><input id="uEmail" type="email" value="${esc(user.email)}" ${existing?'disabled':''}></label><label class="field"><span>Perfil</span><select id="uRole"><option value="cadastrador" ${user.role!=='administrador'?'selected':''}>Cadastrador</option><option value="administrador" ${user.role==='administrador'?'selected':''}>Administrador</option></select></label><label class="field"><span>Status</span><select id="uActive"><option value="true" ${user.active?'selected':''}>Ativo</option><option value="false" ${!user.active?'selected':''}>Inativo</option></select></label>${existing?'':`<label class="field full"><span>Senha temporária</span><input id="uPassword" type="password" minlength="8" autocomplete="new-password"><small class="help">O usuário deverá trocar essa senha no primeiro acesso.</small></label>`}</div></div><div class="modalFoot"><button class="btn" id="cancelUserBtn">Cancelar</button><button class="btn primary" id="saveUserBtn">Salvar usuário</button></div>`);
  $('#closeUserBtn').onclick=closeModal;$('#cancelUserBtn').onclick=closeModal;$('#saveUserBtn').onclick=()=>saveUser(userId);
}
async function saveUser(userId){
  const body={name:$('#uName').value.trim(),role:$('#uRole').value,active:$('#uActive').value==='true'};
  if(!userId){body.email=$('#uEmail').value.trim();body.password=$('#uPassword').value}
  try{await api(userId?`users/${encodeURIComponent(userId)}`:'users',{method:userId?'PUT':'POST',body:JSON.stringify(body)});closeModal();if(userId===currentUser.id){location.reload();return}await loadUsers();toast('Usuário salvo.')}catch(error){toast(error.message)}
}
function openPasswordReset(userId){
  const user=usersCache.find(item=>item.id===userId);
  modal(`<div class="modalHead"><strong>Redefinir senha</strong><button class="iconBtn" id="closeResetBtn" aria-label="Fechar">×</button></div><div class="modalBody"><p class="muted">Usuário: <strong>${esc(user?.name||'')}</strong></p><label class="field"><span>Nova senha temporária</span><input id="resetPassword" type="password" minlength="8" autocomplete="new-password"></label><div class="notice">As sessões desse usuário serão encerradas e a troca da senha será obrigatória no próximo acesso.</div></div><div class="modalFoot"><button class="btn" id="cancelResetBtn">Cancelar</button><button class="btn primary" id="saveResetBtn">Redefinir senha</button></div>`);
  $('#closeResetBtn').onclick=closeModal;$('#cancelResetBtn').onclick=closeModal;$('#saveResetBtn').onclick=()=>resetPassword(userId);
}
async function resetPassword(userId){try{await api(`users/${encodeURIComponent(userId)}/reset-password`,{method:'POST',body:JSON.stringify({password:$('#resetPassword').value})});closeModal();await loadUsers();toast('Senha temporária redefinida.')}catch(error){toast(error.message)}}

$('#bootstrapBtn').onclick=bootstrap;
$('#loginBtn').onclick=login;
$('#loginPassword').addEventListener('keydown',event=>{if(event.key==='Enter')login()});
$('#logoutBtn').onclick=logout;$('#mobileLogoutBtn').onclick=logout;
$$('.navBtn').forEach(button=>button.onclick=()=>switchView(button.dataset.view));
$('#modal').addEventListener('click',event=>{if(event.target===$('#modal')&&currentUser&&!currentUser.mustChangePassword)closeModal()});
$('#modal').addEventListener('cancel',event=>{if(currentUser?.mustChangePassword)event.preventDefault()});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&$('#modal').open&&currentUser&&!currentUser.mustChangePassword)closeModal()});

if('serviceWorker' in navigator)navigator.serviceWorker.getRegistrations().then(registrations=>registrations.forEach(registration=>registration.unregister())).catch(()=>{});

window.closeModal=closeModal;
initAuth();
