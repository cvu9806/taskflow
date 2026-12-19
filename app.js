'use strict';
const $=id=>document.getElementById(id), S={todo:'Cần làm',doing:'Đang thực hiện',done:'Hoàn thành'}, P={low:'Thấp',medium:'Trung bình',high:'Cao'}, C={todo:'#b8c6dc',doing:'#6580e7',done:'#36b184'}, palette=['#6d85e8','#36ac91','#e6a34f','#aa78cf','#e08a9a','#59a3c5'], headers=['id','title','project','status','priority','due','assignee','notes','updated_at'];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random().toString(36).slice(2);
const iso=()=>new Date().toISOString(), day=n=>{let d=new Date();d.setDate(d.getDate()+n);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
function get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}}
function put(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}}
function seed(){return [
['Thiết kế giao diện Dashboard','Personal OS','doing','high',1,'Minh','Hoàn thiện bố cục và biểu đồ'],
['Tạo cấu trúc Google Sheets','Personal OS','done','high',-1,'Minh','Chuẩn hóa dữ liệu'],
['Kết nối API đồng bộ hai chiều','Personal OS','doing','high',3,'Minh','Kiểm tra cơ chế cập nhật'],
['Tạo nhân vật hoạt hình 2D','Remotion Toolkit','doing','medium',4,'Hà','Chuẩn bị bộ nhân vật'],
['Viết kịch bản video đầu tiên','YouTube Studio','todo','medium',2,'Hà','Kịch bản hội thoại 30 giây'],
['Nghiên cứu kênh YouTube','YouTube Studio','done','medium',-2,'Minh','Tổng hợp mẫu video'],
['Xây dựng animation component','Remotion Toolkit','todo','high',6,'Hà','Chuyển động layer'],
['Chuẩn bị tài liệu triển khai','Personal OS','todo','low',7,'Minh','Hướng dẫn GitHub Pages'],
['Tổng hợp thư viện video stock','YouTube Studio','todo','low',8,'Hà','Sắp xếp video stock'],
['Lập kế hoạch nội dung tuần','YouTube Studio','done','medium',0,'Minh','Chọn chủ đề video'],
['Kiểm tra renderer Remotion','Remotion Toolkit','done','medium',-1,'Hà','Đánh giá chi phí render'],
['Sắp xếp tài liệu trên Drive','Personal OS','todo','low',-1,'Minh','Phân loại dữ liệu']
].map((v,i)=>({id:'DEMO-'+String(i+1).padStart(3,'0'),title:v[0],project:v[1],status:v[2],priority:v[3],due:day(v[4]),assignee:v[5],notes:v[6],updated_at:iso()}))}
let demo=get('taskflow.demo',null);if(!Array.isArray(demo)){demo=seed();put('taskflow.demo',demo)}
let tasks=demo.slice(), mode='demo', view='overview', layout='list', project='all', busy=false, token='', expiry=0, sheetNumericId=null, timer=null, lastSync='', error='', logs=[], tt;
const hostingConfig=window.TASKFLOW_GOOGLE_CONFIG||{};
const previousConfig=get('taskflow.config',{});
const localConfig=get('taskflow.oauth.v11',{});
let oauthConfig={clientId:hostingConfig.clientId||localConfig.clientId||previousConfig.clientId||'',pickerKey:hostingConfig.pickerKey||localConfig.pickerKey||'',projectNumber:hostingConfig.projectNumber||localConfig.projectNumber||''};
let cfg={sheetId:'',sheetName:'Tasks',interval:Number(get('taskflow.sync.interval',previousConfig.interval??30))};
let account=null,activeFile=null,availableFiles=[],choosingFile=true;
function toast(t,bad=false){$('toast').textContent=t;$('toast').className='show'+(bad?' error':'');clearTimeout(tt);tt=setTimeout(()=>$('toast').className='',4000)}
function log(t){logs.unshift({t,date:iso()});logs=logs.slice(0,100);renderActivity()}
const projectName=t=>t.project||'Chưa phân loại', projects=()=>[...new Set(tasks.map(projectName))].sort((a,b)=>a.localeCompare(b,'vi')), color=p=>palette[Math.max(0,projects().indexOf(p))%palette.length], pct=(a,b)=>b?Math.round(a*100/b):0;
function status(){
  let live=mode==='live'&&validToken()&&!error, signed=validToken()&&!!account;
  $('connectionPill').className='pill'+(live?' live':error?' error':'');
  $('connectionPill').innerHTML='<i></i>'+(busy?'Đang đồng bộ':live?'Đã kết nối':mode==='live'?'Cần kết nối lại':signed?'Đã đăng nhập':'Dữ liệu mẫu');
  $('sideStatus').textContent=busy?'Đang xử lý…':live?'Đã kết nối':signed?'Đang chọn bảng tính':'Chưa kết nối';
  $('sidebarConnect').textContent=signed?'Quản lý kết nối':'Đăng nhập Google';
  $('demoBanner').classList.toggle('hidden',mode==='live');
  $('syncInfo').textContent=mode==='demo'?'Dữ liệu lưu trong trình duyệt':error?'Lỗi đồng bộ: '+error:'Đồng bộ gần nhất: '+(lastSync?new Date(lastSync).toLocaleTimeString('vi-VN'):'—');
  $('configStatus').className='configstatus'+(error?' error':live?' live':'');
  $('configStatus').textContent=error||(live?'Đã đồng bộ với Google Sheets.':signed?'Đã đăng nhập. Chọn hoặc tạo bảng dữ liệu.':mode==='live'?'Phiên đã hết hạn. Vui lòng kết nối lại.':'Đăng nhập để lưu dữ liệu lên Google Drive.');
  renderConnectionState();
}
function setBusy(v){
  busy=v;
  ['syncButton','saveTask','deleteTask','connectGoogle','demoMode','newTask','createDatabase','refreshFiles','switchAccount','switchConnectedAccount','changeFile','disconnectGoogle'].forEach(id=>$(id).disabled=v);
  status();
}
function renderProjects(){let ps=projects();if(project!=='all'&&!ps.includes(project))project='all';$('navCount').textContent=tasks.length;$('projects').innerHTML=ps.map(p=>'<button class="projectlink '+(project===p?'active':'')+'" data-project="'+esc(p)+'"><i style="--c:'+color(p)+'"></i>'+esc(p)+'</button>').join('');$('filterProject').innerHTML='<option value="all">Tất cả dự án</option>'+ps.map(p=>'<option value="'+esc(p)+'">'+esc(p)+'</option>').join('');$('filterProject').value=project;$('projectOptions').innerHTML=ps.map(p=>'<option value="'+esc(p)+'"></option>').join('')}
function renderStats(){let total=tasks.length,done=tasks.filter(t=>t.status==='done').length,doing=tasks.filter(t=>t.status==='doing').length,todo=total-done-doing,late=tasks.filter(t=>t.status!=='done'&&t.due&&t.due<day(0)).length;let metrics=[['Tổng công việc',total,'☷','#edf0ff','#5270db','Trong '+projects().length+' dự án'],['Đang thực hiện',doing,'◷','#eaf1ff','#4b73da',pct(doing,total)+'% tổng công việc'],['Hoàn thành',done,'✓','#e7f7ee','#2e9e70',pct(done,total)+'% tổng công việc'],['Quá hạn',late,'!','#fff0e9','#d37c5a',late?'Cần được xử lý':'Không có công việc quá hạn']];$('stats').innerHTML=metrics.map(m=>'<div class="stat"><div class="stattop"><span class="sticon" style="--bg:'+m[3]+';--c:'+m[4]+'">'+m[2]+'</span>'+m[0]+'</div><strong>'+m[1]+'</strong><p>'+m[5]+'</p></div>').join('');$('total').textContent=total;$('donut').style.background=total?'conic-gradient('+C.todo+' 0% '+todo/total*100+'%, '+C.doing+' '+todo/total*100+'% '+(todo+doing)/total*100+'%, '+C.done+' '+(todo+doing)/total*100+'% 100%)':'#edf1f7';$('legend').innerHTML=[['todo',todo],['doing',doing],['done',done]].map(([s,n])=>'<div class="legendrow"><i class="dot" style="--c:'+C[s]+'"></i>'+S[s]+'<b>'+n+'</b></div>').join('');$('completion').textContent=pct(done,total)+'%';$('completionBar').style.width=pct(done,total)+'%';$('projectProgress').innerHTML=projects().map(p=>{let a=tasks.filter(t=>projectName(t)===p),n=a.filter(t=>t.status==='done').length;return '<div class="projrow"><div class="projlabel"><i class="dot" style="--c:'+color(p)+'"></i>'+esc(p)+'<b>'+n+'/'+a.length+' · '+pct(n,a.length)+'%</b></div><div class="track"><div style="width:'+pct(n,a.length)+'%;--c:'+color(p)+'"></div></div></div>'}).join('')||'<div class="empty">Chưa có dự án</div>'}
function filtered(){let q=$('query').value.toLowerCase().trim(),s=$('filterStatus').value,sort=$('sort').value;return tasks.filter(t=>(project==='all'||projectName(t)===project)&&(s==='all'||t.status===s)&&(!q||[t.title,t.project,t.assignee,t.notes].some(x=>String(x||'').toLowerCase().includes(q)))).sort((a,b)=>sort==='priority'?({high:0,medium:1,low:2}[a.priority])-({high:0,medium:1,low:2}[b.priority]):sort==='updated'?(b.updated_at||'').localeCompare(a.updated_at||''):(a.due||'9999').localeCompare(b.due||'9999'))}
const badge=t=>'<button class="status '+t.status+'" data-status="'+esc(t.id)+'" title="Đổi trạng thái"><i></i>'+S[t.status]+'</button>', priority=t=>'<span class="priority '+t.priority+'">'+({high:'▴',medium:'•',low:'▾'}[t.priority])+' '+P[t.priority]+'</span>', proj=t=>'<span class="projectcell"><i class="dot" style="--c:'+color(projectName(t))+'"></i>'+esc(projectName(t))+'</span>', date=t=>'<span class="due '+(t.due&&t.due<day(0)&&t.status!=='done'?'late':'')+'">'+esc(t.due?/^\d{4}-\d{2}-\d{2}$/.test(t.due)?t.due.slice(5).split('-').reverse().join('/'):t.due:'—')+'</span>', person=t=>t.assignee?'<span class="person"><span class="avatar">'+esc(t.assignee[0].toUpperCase())+'</span>'+esc(t.assignee)+'</span>':'<span class="due">—</span>';
function renderTasks(){let a=filtered();$('listView').classList.toggle('active',layout==='list');$('boardView').classList.toggle('active',layout==='board');$('taskHeading').textContent=project==='all'?'Công việc':project;$('taskSubtitle').textContent=layout==='board'?'Kéo thả giữa các trạng thái hoặc bấm trạng thái để đổi.':'Theo dõi và cập nhật công việc của bạn';$('count').textContent='Hiển thị '+a.length+' / '+tasks.length+' công việc';if(layout==='list'){$('taskOutput').innerHTML='<div class="tablewrap"><table><thead><tr><th>Tên công việc</th><th>Dự án</th><th>Trạng thái</th><th>Ưu tiên</th><th>Hạn</th><th>Phụ trách</th><th></th></tr></thead><tbody>'+a.map(t=>'<tr><td><div class="taskname"><button class="check '+(t.status==='done'?'done':'')+'" data-check="'+esc(t.id)+'" aria-label="Thay đổi hoàn thành">'+(t.status==='done'?'✓':'')+'</button><button class="tasklink" data-edit="'+esc(t.id)+'">'+esc(t.title)+'<small>'+esc(t.id.slice(0,8))+'</small></button></div></td><td>'+proj(t)+'</td><td>'+badge(t)+'</td><td>'+priority(t)+'</td><td>'+date(t)+'</td><td>'+person(t)+'</td><td><button class="edit" data-edit="'+esc(t.id)+'" aria-label="Chỉnh sửa">⋯</button></td></tr>').join('')+'</tbody></table></div>'+(a.length?'':'<div class="empty">Không có công việc phù hợp</div>')}else{$('taskOutput').innerHTML='<div class="board">'+Object.keys(S).map(s=>{let items=a.filter(t=>t.status===s);return '<div class="column" data-drop="'+s+'"><div class="columnhead"><i class="dot" style="--c:'+C[s]+'"></i>'+S[s]+'<b>'+items.length+'</b></div>'+items.map(t=>'<article class="card" draggable="true" data-drag="'+esc(t.id)+'"><div class="cardhead">'+proj(t)+priority(t)+'</div><button class="tasklink" data-edit="'+esc(t.id)+'">'+esc(t.title)+'</button>'+(t.notes?'<p>'+esc(t.notes.slice(0,120))+'</p>':'')+'<div class="cardfoot">'+date(t)+badge(t)+person(t)+'</div></article>').join('')+(items.length?'':'<div class="empty">Chưa có công việc</div>')+'</div>'}).join('')+'</div>'}}
function renderActivity(){$('activityOutput').innerHTML=logs.map(l=>'<div class="activityrow">'+esc(l.t)+'<small>'+esc(new Date(l.date).toLocaleString('vi-VN'))+'</small></div>').join('')||'<div class="empty">Chưa có hoạt động</div>'}
function render(){status();renderProjects();renderStats();renderTasks();renderActivity()}
function navigate(v){view=v;if(v==='board'||v==='list')layout=v;document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===v));$('overview').classList.toggle('hidden',v!=='overview');$('taskPanel').classList.toggle('hidden',v==='activity');$('activityPanel').classList.toggle('hidden',v!=='activity');let x={overview:['Tổng quan','Tổng quan công việc','Theo dõi tiến độ và tổ chức công việc trong ngày của bạn.'],list:['Công việc','Công việc','Quản lý và ưu tiên mọi nhiệm vụ.'],board:['Bảng Kanban','Bảng Kanban','Kéo thả giữa các trạng thái để cập nhật tiến độ.'],activity:['Hoạt động','Lịch sử hoạt động','Theo dõi các thay đổi và sự kiện đồng bộ.']}[v];$('crumb').textContent=x[0];$('heading').textContent=x[1];$('subheading').textContent=x[2];$('sidebar').classList.remove('open');render()}
function openTask(id){let t=tasks.find(t=>t.id===id);$('taskDialogTitle').textContent=t?'Chi tiết công việc':'Tạo công việc';$('taskId').value=t?.id||'';headers.slice(1,-1).forEach(k=>$(k).value=t?.[k]||(k==='status'?'todo':k==='priority'?'medium':k==='project'&&project!=='all'?project:''));$('deleteTask').classList.toggle('hidden',!t);$('taskDialog').showModal()}
function validToken(){return !!token&&Date.now()<expiry}
function renderConnectionState(){
  const signed=validToken()&&!!account, attached=signed&&mode==='live'&&!choosingFile;
  $('googleSignInView').classList.toggle('hidden',signed);
  $('googleFilesView').classList.toggle('hidden',!signed||attached);
  $('googleConnectedView').classList.toggle('hidden',!attached);
  $('disconnectGoogle').classList.toggle('hidden',!signed&&mode!=='live');
  $('googleSetupHint').classList.toggle('hidden',!!oauthConfig.clientId);
  const name=account?.name||account?.email||'Tài khoản Google', email=account?.email||'';
  ['accountName','connectedName'].forEach(id=>$(id).textContent=name);
  ['accountEmail','connectedEmail'].forEach(id=>$(id).textContent=email);
  ['accountAvatar','connectedAvatar'].forEach(id=>$(id).textContent=name.slice(0,1).toUpperCase());
  $('profileName').textContent=signed?name:'Người dùng';$('profileSub').textContent=signed?(email||'Tài khoản Google'):'Không gian cá nhân';
  $('activeFileName').textContent=activeFile?.name||'TaskFlow';
  if(activeFile?.id)$('openSpreadsheet').href='https://docs.google.com/spreadsheets/d/'+encodeURIComponent(activeFile.id)+'/edit';else $('openSpreadsheet').removeAttribute('href');
  $('pickerNote').textContent=oauthConfig.pickerKey&&oauthConfig.projectNumber?'Chỉ mở các file mà bạn chọn.':'Để chọn file bất kỳ trong Drive, chủ sở hữu cần bật Google Picker API (tùy chọn).';
  $('browseDrive').disabled=busy||!oauthConfig.pickerKey||!oauthConfig.projectNumber;
}
function settings(){
  $('clientId').value=oauthConfig.clientId;$('pickerKey').value=oauthConfig.pickerKey;$('projectNumber').value=oauthConfig.projectNumber;
  $('interval').value=String(cfg.interval);$('origin').textContent=location.origin;
  if(!oauthConfig.clientId)$('ownerSetup').open=true;
  if(mode==='live'&&validToken())choosingFile=false;
  status();
  if(!$('configDialog').open)$('configDialog').showModal();
}
const DRIVE_SCOPE='https://www.googleapis.com/auth/drive.file';
const SHEETS_BASE='https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE_BASE='https://www.googleapis.com/drive/v3/files';
async function authRequest(url,method='GET',body){
  if(!validToken()){token='';throw Error('Phiên Google hết hạn. Vui lòng đăng nhập lại.')}
  let r=await fetch(url,{method,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  if(!r.ok){let x=await r.json().catch(()=>null);if(r.status===401){token='';expiry=0}throw Error(x?.error?.message||'Google API lỗi '+r.status)}
  return r.status===204?{}:r.json();
}
async function api(path,method='GET',body){return authRequest(SHEETS_BASE+'/'+encodeURIComponent(cfg.sheetId)+path,method,body)}
function showFiles(){
  if(!availableFiles.length){$('fileList').innerHTML='<div class="empty">Chưa có bảng tính đã cấp quyền. Hãy tạo bảng mới.</div>';return}
  $('fileList').innerHTML=availableFiles.map(f=>'<button type="button" class="file-row" data-db-id="'+esc(f.id)+'"><span class="sheet-art">▤</span><span class="file-copy"><b>'+esc(f.name||'Google Sheets')+'</b><small>'+esc(f.modifiedTime?'Cập nhật '+new Date(f.modifiedTime).toLocaleDateString('vi-VN'):'Google Sheets')+'</small></span><span class="open-file">Kết nối</span></button>').join('');
}
async function loadAvailableFiles(){
  let result=[],pageToken='';
  do {
    let q=new URLSearchParams({q:"trashed = false and mimeType = 'application/vnd.google-apps.spreadsheet'",fields:'nextPageToken,files(id,name,modifiedTime,capabilities(canEdit))',pageSize:'100',orderBy:'modifiedTime desc'});
    if(pageToken)q.set('pageToken',pageToken);
    let response=await authRequest(DRIVE_BASE+'?'+q.toString());
    result.push(...(response.files||[]).filter(f=>f.capabilities?.canEdit!==false));pageToken=response.nextPageToken||'';
  }while(pageToken&&result.length<1000);
  availableFiles=result;showFiles();return result;
}
function clearLiveData(){
  clearInterval(timer);mode='demo';tasks=demo.slice();activeFile=null;cfg.sheetId='';sheetNumericId=null;lastSync='';choosingFile=true;project='all';logs=[];
}
function signOut(){
  clearLiveData();account=null;token='';expiry=0;availableFiles=[];error='';showFiles();log('Đã trở về không gian dữ liệu mẫu');render();
}
function lastFiles(){let x=get('taskflow.lastFiles.v11',{});return x&&typeof x==='object'&&!Array.isArray(x)?x:{}}
function accountKey(){return account?.sub?'acct:'+account.sub:''}
async function attachDatabase(file){
  const prev={sheetId:cfg.sheetId,sheetNumericId,mode,tasks,activeFile,lastSync,project,choosingFile};
  try{
    cfg.sheetId=file.id;sheetNumericId=null;await initSheet();let rows=await readRows();
    if(!activeFile||activeFile.id!==file.id)logs=[];
    mode='live';activeFile=file;project='all';choosingFile=false;accept(rows);
    let key=accountKey();if(key){let saved=lastFiles();saved[key]=file.id;put('taskflow.lastFiles.v11',saved)}
    startTimer();log('Đã kết nối bảng '+(file.name||'Google Sheets'));toast('Kết nối thành công — '+tasks.length+' công việc');
  }catch(e){cfg.sheetId=prev.sheetId;({sheetNumericId,mode,tasks,activeFile,lastSync,project,choosingFile}=prev);throw e}
}
async function withConnectionAction(fn){
  if(busy)return;setBusy(true);error='';
  try{await fn()}catch(e){error=e.message||String(e);toast(error,true)}finally{setBusy(false)}
}
async function connect(){
  if(!oauthConfig.clientId){$('ownerSetup').open=true;$('clientId').focus();toast('Hãy thiết lập OAuth Client ID một lần trước khi đăng nhập.',true);return}
  if(!window.google?.accounts?.oauth2){toast('Không tải được Google Identity Services. Mở website trong trình duyệt và kiểm tra mạng.',true);return}
  await withConnectionAction(async()=>{
    const result=await new Promise((ok,no)=>{
      let client=google.accounts.oauth2.initTokenClient({
        client_id:oauthConfig.clientId,scope:'openid email profile '+DRIVE_SCOPE,
        // Request limited file access, not previously granted broad spreadsheet scopes.
        include_granted_scopes:false,
        callback:r=>r.error?no(Error(r.error_description||r.error)):ok(r),
        error_callback:e=>no(Error(e.type==='popup_closed'?'Đã đóng cửa sổ đăng nhập Google':e.type||'Không mở được đăng nhập Google'))
      });client.requestAccessToken({prompt:'select_account'});
    });
    if(!google.accounts.oauth2.hasGrantedAllScopes(result,DRIVE_SCOPE))throw Error('Bạn chưa cấp quyền truy cập các file của ứng dụng.');
    // Get identity before switching state; Google, not localStorage, controls access.
    let profileResponse=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+result.access_token}});
    if(!profileResponse.ok)throw Error('Không nhận được thông tin tài khoản. Vui lòng cấp quyền xác thực Google.');
    let nextAccount=await profileResponse.json();if(!nextAccount.sub)throw Error('Không xác định được tài khoản Google.');
    clearLiveData();availableFiles=[];showFiles();account=nextAccount;token=result.access_token;expiry=Date.now()+(Number(result.expires_in)||3600)*1000-30000;error='';render();
    const files=await loadAvailableFiles(),remembered=lastFiles()[accountKey()],match=files.find(f=>f.id===remembered);
    if(match){try{await attachDatabase(match)}catch(e){error='Không mở được bảng lần trước. Hãy chọn bảng khác: '+e.message}}
    else log('Đã đăng nhập Google; chọn hoặc tạo bảng tính để đồng bộ.');
  });
}
async function createDatabase(){
  if(!validToken()){toast('Hãy đăng nhập Google trước.',true);return}
  await withConnectionAction(async()=>{
    let created=await authRequest(SHEETS_BASE,'POST',{properties:{title:'TaskFlow – Quản lý công việc'},sheets:[{properties:{title:'Tasks',gridProperties:{frozenRowCount:1,columnCount:12,rowCount:1000}}}]});
    const f={id:created.spreadsheetId,name:created.properties?.title||'TaskFlow – Quản lý công việc',modifiedTime:iso()};
    if(!f.id)throw Error('Không nhận được ID của bảng tính mới.');
    availableFiles=[f,...availableFiles.filter(x=>x.id!==f.id)];showFiles();
    try{await attachDatabase(f)}catch(e){throw Error('Đã tạo bảng tính trên Drive nhưng chưa khởi tạo được dữ liệu: '+e.message)}
    // New database only: style the header and keep due dates as plain text.
    try{await api(':batchUpdate','POST',{requests:[
      {repeatCell:{range:{sheetId:sheetNumericId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:9},cell:{userEnteredFormat:{backgroundColor:{red:.16,green:.25,blue:.43},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}}}},fields:'userEnteredFormat(backgroundColor,textFormat)'}},
      {repeatCell:{range:{sheetId:sheetNumericId,startRowIndex:1,startColumnIndex:5,endColumnIndex:6},cell:{userEnteredFormat:{numberFormat:{type:'TEXT'}}},fields:'userEnteredFormat.numberFormat'}},
      {updateDimensionProperties:{range:{sheetId:sheetNumericId,dimension:'COLUMNS',startIndex:1,endIndex:2},properties:{pixelSize:320},fields:'pixelSize'}}
    ]})}catch{log('Bảng đã kết nối, nhưng chưa áp dụng được định dạng trang tính.') }
  });
}
let pickerLoadPromise;
function loadPicker(){
  if(window.google?.picker)return Promise.resolve();
  if(pickerLoadPromise)return pickerLoadPromise;
  pickerLoadPromise=new Promise((resolve,reject)=>{
    const fail=()=>{pickerLoadPromise=null;reject(Error('Không tải được Google Picker. Kiểm tra mạng và thử lại.'))};
    const ready=()=>{if(!window.gapi?.load){fail();return}gapi.load('picker',{callback:resolve,onerror:fail,timeout:10000,ontimeout:fail})};
    if(window.gapi?.load){ready();return}
    let script=document.createElement('script');script.src='https://apis.google.com/js/api.js';script.async=true;script.onload=ready;script.onerror=fail;document.head.append(script);
  });
  return pickerLoadPromise;
}
async function browseDrive(){
  if(!validToken()||!oauthConfig.pickerKey||!oauthConfig.projectNumber)return;
  await withConnectionAction(async()=>{
    await loadPicker();
    const picker=new google.picker.PickerBuilder()
      .setAppId(oauthConfig.projectNumber).setDeveloperKey(oauthConfig.pickerKey).setOAuthToken(token)
      .setOrigin(location.origin).setLocale('vi')
      .addView(new google.picker.DocsView(google.picker.ViewId.SPREADSHEETS))
      .setCallback(async data=>{
        if(data.action===google.picker.Action.PICKED){
          const picked=data.docs?.[0];if(!picked?.id)return;
          choosingFile=true;if(!$('configDialog').open)$('configDialog').showModal();
          await withConnectionAction(async()=>{await attachDatabase({id:picked.id,name:picked.name||'Google Sheets'});});
        }else if(data.action===google.picker.Action.CANCEL){choosingFile=true;if(!$('configDialog').open)$('configDialog').showModal();status()}
      }).build();
    $('configDialog').close();picker.setVisible(true);
  });
}
const range=s=>encodeURIComponent("'"+cfg.sheetName.replace(/'/g,"''")+"'!"+s);
const decode=r=>({id:String(r[0]||''),title:String(r[1]||''),project:String(r[2]||''),status:S[r[3]]?r[3]:'todo',priority:P[r[4]]?r[4]:'medium',due:String(r[5]||''),assignee:String(r[6]||''),notes:String(r[7]||''),updated_at:String(r[8]||'')});
const encode=t=>headers.map(k=>String(t[k]||''));
async function initSheet(){let a=await api('?fields=sheets.properties'),s=a.sheets?.find(v=>v.properties.title===cfg.sheetName);if(!s){let x=await api(':batchUpdate','POST',{requests:[{addSheet:{properties:{title:cfg.sheetName}}}]});sheetNumericId=x.replies[0].addSheet.properties.sheetId}else sheetNumericId=s.properties.sheetId;let data=(await api('/values/'+range('A1:I')+'?valueRenderOption=FORMATTED_VALUE')).values||[];if(!data[0]?.some(Boolean)){if(data.slice(1).some(r=>r.some(Boolean)))throw Error('Tab có dữ liệu nhưng thiếu tiêu đề. Chọn tab trống khác.');await api('/values/'+range('A1:I1')+'?valueInputOption=RAW','PUT',{values:[headers]})}else if(headers.some((h,i)=>h!==data[0][i]))throw Error('Cấu trúc cột không đúng. Chọn tab trống mới hoặc khôi phục hàng tiêu đề.')}
async function readRows(){let data=(await api('/values/'+range('A1:I')+'?valueRenderOption=FORMATTED_VALUE')).values||[];if(headers.some((h,i)=>data[0]?.[i]!==h))throw Error('Hàng tiêu đề thay đổi. Khôi phục đúng cấu trúc.');let found=new Set(),rows=[],ids=[];for(let i=1;i<data.length;i++){if(!data[i][1])continue;let t=decode(data[i]);if(!t.id){t.id=uid();ids.push({range:"'"+cfg.sheetName.replace(/'/g,"''")+"'!A"+(i+1),values:[[t.id]]})}if(found.has(t.id))throw Error('ID bị trùng: '+t.id);found.add(t.id);rows.push({t,index:i+1})}if(ids.length)await api('/values:batchUpdate','POST',{valueInputOption:'RAW',data:ids});return rows}
function accept(rows){let changed=JSON.stringify(tasks)!==JSON.stringify(rows.map(x=>x.t));tasks=rows.map(x=>x.t);lastSync=iso();error='';render();return changed}
async function sync(quiet=false){if(busy)return;if(mode==='demo'){if(!quiet)toast('Kết nối Google Sheets để đồng bộ dữ liệu thật.');return}setBusy(true);try{let changed=accept(await readRows());if(changed)log('Nhận dữ liệu cập nhật từ Google Sheets');if(!quiet)toast(changed?'Đã nhận dữ liệu mới':'Dữ liệu đã đồng bộ')}catch(e){error=e.message;if(!quiet)toast(error,true)}finally{setBusy(false)}}
function startTimer(){clearInterval(timer);if(mode==='live'&&Number(cfg.interval)>0)timer=setInterval(()=>{if(document.visibilityState==='visible'&&token)sync(true)},cfg.interval*1000)}
async function mutate(action,t){if(busy){toast('Đang đồng bộ, vui lòng thử lại.',true);return false}setBusy(true);try{if(mode==='demo'){tasks=action==='delete'?tasks.filter(x=>x.id!==t.id):tasks.some(x=>x.id===t.id)?tasks.map(x=>x.id===t.id?t:x):[...tasks,t];demo=tasks.slice();error='';if(!put('taskflow.demo',demo))throw Error('Không lưu được vào trình duyệt.')}else{let rows=await readRows(),existing=rows.find(x=>x.t.id===t.id);if(action==='delete'){if(existing)await api(':batchUpdate','POST',{requests:[{deleteDimension:{range:{sheetId:sheetNumericId,dimension:'ROWS',startIndex:existing.index-1,endIndex:existing.index}}}]})}else if(existing)await api('/values/'+range('A'+existing.index+':I'+existing.index)+'?valueInputOption=RAW','PUT',{values:[encode(t)]});else if(action==='create')await api('/values/'+range('A:I')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS','POST',{values:[encode(t)]});else{accept(rows);throw Error('Dòng đã bị xóa trên Google Sheets.')}try{accept(await readRows())}catch(e){error='Đã ghi lên Sheet nhưng chưa làm mới được: '+e.message;toast(error,true);return true}}log((action==='delete'?'Đã xóa: ':action==='create'?'Đã tạo: ':'Đã cập nhật: ')+t.title);render();toast(mode==='live'?'Đã lưu vào Google Sheets':'Đã lưu dữ liệu demo');return true}catch(e){error=e.message;toast(error,true);return false}finally{setBusy(false)}}
async function change(id,s){let t=tasks.find(t=>t.id===id);if(t&&t.status!==s)await mutate('update',{...t,status:s,updated_at:iso()})}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>navigate(b.dataset.view));document.querySelectorAll('[data-connect]').forEach(b=>b.onclick=settings);document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close());$('menu').onclick=()=>$('sidebar').classList.toggle('open');$('newTask').onclick=()=>openTask();$('syncButton').onclick=()=>sync();$('clearProject').onclick=()=>{project='all';render()};$('projects').onclick=e=>{let b=e.target.closest('[data-project]');if(b){project=b.dataset.project;navigate(view==='activity'?'list':view)}};$('filterProject').onchange=e=>{project=e.target.value;render()};$('query').oninput=renderTasks;$('filterStatus').onchange=renderTasks;$('sort').onchange=renderTasks;$('listView').onclick=()=>{layout='list';renderTasks()};$('boardView').onclick=()=>{layout='board';renderTasks()};
$('taskOutput').onclick=e=>{let b=e.target.closest('[data-edit],[data-check],[data-status]');if(!b)return;if(b.dataset.edit)openTask(b.dataset.edit);else{let t=tasks.find(t=>t.id===(b.dataset.check||b.dataset.status));if(t)change(t.id,b.dataset.check?(t.status==='done'?'todo':'done'):({todo:'doing',doing:'done',done:'todo'}[t.status]))}};
let dragging='';$('taskOutput').ondragstart=e=>{let c=e.target.closest('[data-drag]');if(c){dragging=c.dataset.drag;e.dataTransfer.setData('text/plain',dragging);e.dataTransfer.effectAllowed='move'}};$('taskOutput').ondragover=e=>{let c=e.target.closest('[data-drop]');if(c){e.preventDefault();c.classList.add('over')}};$('taskOutput').ondragleave=e=>{let c=e.target.closest('[data-drop]');if(c&&!c.contains(e.relatedTarget))c.classList.remove('over')};$('taskOutput').ondrop=e=>{let c=e.target.closest('[data-drop]');if(c){e.preventDefault();c.classList.remove('over');if(dragging)change(dragging,c.dataset.drop);dragging=''}};$('taskOutput').ondragend=()=>{dragging='';document.querySelectorAll('.over').forEach(x=>x.classList.remove('over'))};
$('taskForm').onsubmit=async e=>{e.preventDefault();let id=$('taskId').value,t={id:id||uid(),updated_at:iso()};headers.slice(1,-1).forEach(k=>t[k]=$(k).value.trim());if(!t.title){toast('Nhập tên công việc.',true);return}if(await mutate(id?'update':'create',t))$('taskDialog').close()};$('deleteTask').onclick=async()=>{let t=tasks.find(t=>t.id===$('taskId').value);if(t&&confirm('Xóa công việc "'+t.title+'"?')&&await mutate('delete',t))$('taskDialog').close()};$('connectGoogle').onclick=connect;
$('switchAccount').onclick=connect;
$('switchConnectedAccount').onclick=connect;
$('createDatabase').onclick=createDatabase;
$('refreshFiles').onclick=()=>withConnectionAction(loadAvailableFiles);
$('fileList').onclick=e=>{let b=e.target.closest('[data-db-id]');if(!b)return;let f=availableFiles.find(x=>x.id===b.dataset.dbId);if(f)withConnectionAction(()=>attachDatabase(f))};
$('browseDrive').onclick=browseDrive;
$('changeFile').onclick=()=>{choosingFile=true;status();withConnectionAction(loadAvailableFiles)};
$('disconnectGoogle').onclick=()=>{signOut();toast('Đã ngắt kết nối Google')};
$('demoMode').onclick=()=>{signOut();$('configDialog').close();toast('Đã chuyển về demo')};
$('interval').onchange=()=>{cfg.interval=Number($('interval').value);put('taskflow.sync.interval',cfg.interval);startTimer();toast('Đã lưu chu kỳ đồng bộ')};
$('copyOrigin').onclick=async()=>{try{await navigator.clipboard.writeText(location.origin);toast('Đã sao chép địa chỉ website')}catch{toast('Không sao chép tự động được. Hãy sao chép địa chỉ hiển thị.',true)}};
$('ownerForm').onsubmit=e=>{
  e.preventDefault();let next={clientId:$('clientId').value.trim(),pickerKey:$('pickerKey').value.trim(),projectNumber:$('projectNumber').value.trim()};
  if(!/^[a-zA-Z0-9_-]+[.]apps[.]googleusercontent[.]com$/.test(next.clientId)){toast('Client ID phải có dạng …apps.googleusercontent.com.',true);return}
  if(next.projectNumber&&!/^\d+$/.test(next.projectNumber)){toast('Project Number phải là số.',true);return}
  if(next.clientId!==oauthConfig.clientId&&account)signOut();
  oauthConfig=next;put('taskflow.oauth.v11',next);$('ownerSetup').open=false;status();toast('Đã lưu cấu hình. Bây giờ bạn có thể đăng nhập Google.');
};
document.addEventListener('visibilitychange',()=>{if(mode==='live'&&document.visibilityState==='visible'&&token)sync(true)});$('today').textContent=new Date().toLocaleDateString('vi-VN',{weekday:'long',day:'numeric',month:'long',year:'numeric'});log('Đã mở không gian làm việc mẫu');render();
