import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { readFile } from 'node:fs/promises';
import { randomInt, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const server = createServer(app);
const io = new Server(server);
const cards = JSON.parse(await readFile(path.join(here, 'cards.json'), 'utf8'));
io.use(async (socket, next) => {
  const token = socket.handshake.auth?.accessToken;
  const projectUrl = process.env.SUPABASE_URL || 'https://nwelunrcpimdynzsunym.supabase.co';
  const publicKey = process.env.SUPABASE_ANON_KEY;
  if (!token || !publicKey) return next(new Error('Debes iniciar sesión para conectarte a LegalPlay.'));
  try {
    const response = await fetch(`${projectUrl}/auth/v1/user`, {headers:{apikey:publicKey,authorization:`Bearer ${token}`}});
    if (!response.ok) return next(new Error('Tu sesión no es válida. Inicia sesión nuevamente.'));
    const user = await response.json();
    if (!user.email_confirmed_at) return next(new Error('Confirma tu correo antes de conectarte.'));
    socket.data.authUserId = user.id;
    next();
  } catch {
    next(new Error('No se pudo validar tu sesión con Supabase.'));
  }
});
app.use(express.json());
app.use(express.static(path.join(here, 'public')));
app.get('/supabase-config.js', (_req, res) => {
  res.type('application/javascript').send(`window.LEGALPLAY_SUPABASE = ${JSON.stringify({url:process.env.SUPABASE_URL||'https://nwelunrcpimdynzsunym.supabase.co',key:process.env.SUPABASE_ANON_KEY||''})};`);
});
app.get('/api/cards', (_req, res) => res.json(cards.map(({correctOption, explanation, source, hintOrRule, ...card}) => card)));
app.post('/api/answer', (req, res) => {
  const card = cards.find(c => c.id === req.body?.cardId);
  if (!card) return res.status(404).json({error:'No encontramos esa tarjeta.'});
  const option = String(req.body?.option || '').toUpperCase();
  if (option && !card.options.some(o => o.key === option)) return res.status(400).json({error:'Opción no válida.'});
  res.json({correct:option === card.correctOption, correctOption:card.correctOption, correctText:card.options.find(o => o.key === card.correctOption)?.text || '', explanation:card.explanation, source:card.source});
});
app.get('/api/hint/:id', (req, res) => {
  const card = cards.find(c => c.id === req.params.id);
  if (!card) return res.status(404).json({error:'No encontramos esa tarjeta.'});
  res.json({hint:card.hintOrRule});
});
app.get('/api/fifty/:id', (req, res) => {
  const card = cards.find(c => c.id === req.params.id);
  if (!card) return res.status(404).json({error:'No encontramos esa tarjeta.'});
  res.json({remove:card.options.filter(o => o.key !== card.correctOption).slice(0,2).map(o => o.key)});
});
app.get('/api/health', (_req,res)=>res.json({ok:true,version:'0.1.0'}));

const rooms = new Map();
const avatarIds = new Set(['socrates','montesquieu','rousseau','aristoteles','kelsen','maquiavelo']);
const modes = {
  inicial: {seconds:20, hint:false, help:false, double:false},
  analisis: {seconds:20, hint:false, help:false, double:false}
};
const jokerIds=['hint','fifty','extension','second','appeal','double'];
const jokerCount=p=>Array.isArray(p?.wildcards)?p.wildcards.length:Number(p?.wildcards)||0;
function grantJoker(p,mode='analisis'){const owned=Array.isArray(p.wildcards)?p.wildcards:[];if(owned.length>=2)return null;const options=jokerIds.filter(id=>!(mode==='inicial'&&id==='hint')&&!owned.includes(id));if(!options.length)return null;const id=options[randomInt(options.length)];p.wildcards=[...owned,id];return id;}
function spendJoker(p,id){if(!Array.isArray(p.wildcards))return false;const i=p.wildcards.indexOf(id);if(i<0)return false;p.wildcards.splice(i,1);return true;}
const publicPlayer = p => ({id:p.id,name:p.name,avatar:p.avatar,score:p.score,position:p.position,wildcards:p.wildcards,online:p.online,ready:!!p.ready});
function historyView(room){
 const names=new Map(room.players.map(p=>[p.id,p.name]));
 const wildcardNames={start:'paso por Inicio',hint:'pista',fifty:'50/50',extension:'+15 segundos',second:'segundo intento',appeal:'cambio de tarjeta',double:'doble puntaje'};
 const categoryNames={start:'Inicio',expediente:'Expediente',mente:'Mente',desafio:'Desafío',tribunal:'Tribunal',comodin:'Comodín'};
 return room.log.slice(-40).reverse().map(entry=>{
  const player=names.get(entry.playerId)||'Un jugador';
  let text='',event={at:entry.at,playerName:player};
  if(entry.type==='game_started'){text=`Partida iniciada · ${room.players.length} jugadores.`;event.type='system';event.title=text;}
  else if(entry.type==='roll'){text=`${player} lanzó ${entry.die} y llegó a la casilla ${entry.tile+1} · ${categoryNames[entry.category]||'Tablero'}.`;event.type='move';event.title=text;}
  else if(entry.type==='hint'){text=`${player} usó una pista en ${entry.cardId}.`;event.type='wildcard';event.title=text;}
  else if(entry.type==='wildcard'){text=`${player} usó ${wildcardNames[entry.wildcard]||'un comodín'}${entry.newCard?` y cambió a ${entry.newCard}`:''}.`;event.type='wildcard';event.title=text;}
  else if(entry.type==='answer_result'){const card=cards.find(c=>c.id===entry.cardId),answer=card?.options.find(o=>o.key===entry.answer);text=`${player} respondió ${entry.correct?'correctamente':'incorrectamente'} · ${entry.cardId||'tarjeta'}.`;event={...event,type:'answer',title:card?.title||entry.cardId||'Respuesta',cardId:entry.cardId,answerText:answer?.text||entry.answer||'Tiempo agotado',correct:entry.correct,correctText:card?.options.find(o=>o.key===card.correctOption)?.text||'',explanation:card?.explanation||'',source:card?.source||'',text};}
  else if(entry.type==='game_finished'){text=`Partida terminada · ganador: ${names.get(entry.winnerId)||'jugador'}.`;event.type='system';event.title=text;}
  else if(entry.type==='majority_vote'){text='El grupo revisó la respuesta en el tribunal.';event.type='system';event.title=text;}
  else if(entry.type==='score'){text=`${player} sumó ${entry.points} puntos.`;event.type='system';event.title=text;}
  return text?{...event,text}:null;
 }).filter(Boolean);
}
function view(room, viewerId) {
  const card=room.currentCard;
  return {id:room.id,mode:room.mode,target:room.target,status:room.status,stage:room.stage,capacity:room.capacity,characterDeadline:room.characterDeadline,hostId:room.hostId,players:room.players.map(publicPlayer),turn:room.turn,round:room.round,phase:room.phase,deadline:room.deadline,durationSeconds:room.durationSeconds,roll:room.roll,latest:room.latest,winner:room.winner,pendingWinner:room.pendingWinner||null,hintRevealed:room.hintRevealed,doubleActive:room.doubleActive,usedWildcards:room.usedWildcards||[],
  startedAt:room.startedAt||null,history:historyView(room),card: card ? {id:card.id,title:card.title,subject:card.subject,category:card.category,prompt:card.prompt,timeSeconds:card.timeSeconds,basePoints:card.basePoints,options:card.options,hiddenOptions:room.hiddenOptions||[],secondChance:room.secondChance,hintOrRule:(room.mode==='inicial'||room.hintRevealed||room.phase==='reveal')?card.hintOrRule:'',correctOption:room.phase==='reveal'?card.correctOption:'',correctText:room.phase==='reveal'?card.options.find(o=>o.key===card.correctOption)?.text:'',explanation:room.phase==='reveal'?card.explanation:'',source:room.phase==='reveal'?card.source:''} : null,
    myAnswer:viewerId?room.answers[viewerId]??'':null, voteOptions: room.phase==='vote'?room.players.filter(p=>p.id!==room.actorId).map(p=>({id:p.id,name:p.name})):[]};
}
function emit(room){for(const p of room.players)io.to(p.socketId).emit('state',view(room,p.id));}
function log(room,entry){room.log.push({at:new Date().toISOString(),...entry});}
function nextPlayer(room){
 room.turn=(room.turn+1)%room.players.length;
 if(room.turn===0)room.round++;
 if(room.round>8){finish(room);return;}
 room.phase='ready';room.deadline=null;room.moveDeadline=null;room.currentCard=null;room.roll=null;room.answers={};room.votes={};room.actorId=null;room.hintRevealed=false;room.hiddenOptions=[];room.secondChance=false;room.usedWildcards=[];room.durationSeconds=0;emit(room);
}
function finish(room){room.status='finished';room.phase='finished';room.deadline=null;room.winner=[...room.players].sort((a,b)=>b.score-a.score)[0]?.id;log(room,{type:'game_finished',winnerId:room.winner,round:room.round});emit(room);}
function award(room,playerId,points,reason){const p=room.players.find(x=>x.id===playerId);if(!p)return;p.score+=points;log(room,{type:'score',playerId,points,reason,scoreAfter:p.score});}
function draw(room,category,difficulty=null){
 const used=new Set(room.usedCards);let pool=cards.filter(c=>c.category===category&&c.category!=='comodin'&&!used.has(c.id)&&(!difficulty||c.difficulty===difficulty));
 if(!pool.length&&difficulty)return null;
 if(!pool.length)pool=cards.filter(c=>['expediente','mente','tribunal','desafio'].includes(c.category)&&!used.has(c.id));
 if(!pool.length)return null;
 const c=pool[randomInt(pool.length)];room.usedCards.push(c.id);return c;
}
function reveal(room,correct,reason){
 const p=room.players[room.turn];room.phase='reveal';room.deadline=null;
 if(correct){const pts=room.doubleActive?2:1;award(room,p.id,pts,reason);room.latest={correct:true,text:`¡Correcto! +${pts} punto${pts===1?'':'s'}.`,playerId:p.id};}
 else {room.latest={correct:false,text:'Respuesta incorrecta. Revisen la solución y explicación.',playerId:p.id};}
 room.doubleActive=false;log(room,{type:'answer_result',cardId:room.currentCard?.id,playerId:p.id,answer:room.answers[p.id]??'',correct,reason});
 if(correct&&p.score>=room.target)room.pendingWinner=p.id;
 emit(room);
}
function completeMovement(room){
 room.moveDeadline=null;
 if(!room.currentCard){room.phase='reveal';room.deadline=null;emit(room);return;}
 room.phase='answer';room.durationSeconds=Math.min(room.currentCard.timeSeconds,modes[room.mode].seconds);room.hintRevealed=room.mode==='inicial';room.deadline=Date.now()+room.durationSeconds*1000;emit(room);
}
function rollDiceForRoom(room,playerId){
 if(!room||room.status!=='playing'||room.phase!=='ready'||room.players[room.turn]?.id!==playerId)return;
 const die=randomInt(1,7),p=room.players[room.turn],oldPosition=p.position;
 const crossedStart=Array.from({length:die},(_,i)=>(oldPosition+i+1)%16).includes(0);
 const destination=(oldPosition+die)%16;
 const startJoker=crossedStart?grantJoker(p,room.mode):null;
 if(startJoker)log(room,{type:'wildcard',wildcard:'start',joker:startJoker,playerId:p.id});
 const categories=['start','expediente','mente','desafio','tribunal','mente','expediente','comodin','tribunal','mente','desafio','expediente','tribunal','desafio','expediente','mente'];
 const cat=categories[destination];
 log(room,{type:'roll',playerId:p.id,die,tile:destination,category:cat});
 room.actorId=p.id;room.roll=die;room.destination=destination;room.crossedStart=!!startJoker;room.latest=startJoker?{type:'start_reward',startReward:true,gained:true,joker:startJoker,playerId:p.id}:null;
 room.deadline=null;room.durationSeconds=0;room.moveDeadline=Date.now()+10000;room.answers={};room.votes={};room.hintRevealed=false;room.hiddenOptions=[];room.secondChance=false;room.doubleActive=false;room.usedWildcards=[];
 if(cat==='comodin'||cat==='start'){
  const joker=cat==='comodin'?grantJoker(p,room.mode):startJoker,gained=!!joker;
  room.latest={type:'wildcard',origin:cat==='start'?'inicio':'comodin',startReward:cat==='start'&&!!startJoker,gained,joker,correct:gained,text:gained?'Ganaste un comodín.':'Ya tienes el máximo de 2 comodines.',playerId:p.id};room.currentCard=null;
 }else{room.currentCard=draw(room,cat);if(!room.currentCard){finish(room);return;}}
 room.phase='moving';emit(room);
}
function removePlayer(room,playerId){
 const index=room.players.findIndex(p=>p.id===playerId);if(index<0)return;
 const wasTurn=index===room.turn;room.players.splice(index,1);
 if(!room.players.length){rooms.delete(room.id);return;}
 if(room.hostId===playerId)room.hostId=room.players[0].id;
 if(room.stage==='characters'&&room.players.length<2){room.stage='lobby';room.characterDeadline=null;for(const p of room.players){p.ready=false;p.avatar=null;}}
 if(index<room.turn)room.turn--;
 else if(wasTurn){room.turn%=room.players.length;if(room.status==='playing'){room.phase='ready';room.deadline=null;room.moveDeadline=null;room.currentCard=null;room.actorId=null;room.answers={};room.latest={text:'El participante salió. Continúa la partida.'};}}
 if(room.stage==='characters'&&room.players.length>=2&&room.players.every(p=>p.avatar))finishCharacterSelection(room);else emit(room);
}
function finishCharacterSelection(room,randomize=false){
 if(!room||room.stage!=='characters')return;
 const taken=new Set(room.players.map(p=>p.avatar).filter(Boolean));
 for(const p of room.players){if(p.avatar)continue;const choices=[...avatarIds].filter(id=>!taken.has(id));if(!choices.length)break;p.avatar=choices[randomInt(choices.length)];taken.add(p.avatar);}
 if(room.players.some(p=>!p.avatar))return;
 const availableJokers=jokerIds.filter(id=>!(room.mode==='inicial'&&id==='hint'));const jokerPool=[...availableJokers];for(let i=jokerPool.length-1;i>0;i--){const j=randomInt(i+1);[jokerPool[i],jokerPool[j]]=[jokerPool[j],jokerPool[i]];}room.players.forEach((p,i)=>{p.wildcards=[jokerPool[i]];});
 room.capacity=room.players.length;room.stage='playing';room.status='playing';room.characterDeadline=null;room.phase='ready';room.startedAt=new Date().toISOString();room.turn=randomInt(room.players.length);room.round=1;room.log.push({at:room.startedAt,type:'game_started',mode:room.mode,playerIds:room.players.map(p=>p.id)});emit(room);
}
io.on('connection',socket=>{
 socket.on('createRoom',({name,mode='analisis',target=5}={})=>{
  const capacity=6;
  if(!name?.trim()||!modes[mode]||!Number.isInteger(Number(target))||Number(target)<4||Number(target)>10)return socket.emit('errorMessage','Revisa el alias, modo y meta de 4 a 10 puntos.');
  const id=randomUUID().slice(0,6).toUpperCase();const player={id:randomUUID(),authUserId:socket.data.authUserId,socketId:socket.id,name:name.trim().slice(0,24),avatar:null,score:0,position:0,wildcards:1,online:true,answers:0,ready:false};
  const room={id,mode,target:Number(target),capacity,status:'waiting',stage:'lobby',characterDeadline:null,hostId:player.id,players:[player],turn:0,round:1,phase:'lobby',deadline:null,durationSeconds:0,moveDeadline:null,roll:null,currentCard:null,usedCards:[],answers:{},votes:{},log:[],latest:null,winner:null,actorId:null,hintRevealed:false,doubleActive:false,hiddenOptions:[],secondChance:false,usedWildcards:[],seedAt:new Date().toISOString()};rooms.set(id,room);socket.join(id);socket.data.roomId=id;socket.data.playerId=player.id;socket.emit('joined',{roomId:id,playerId:player.id});emit(room);
 });
 socket.on('joinRoom',({roomId,name}={})=>{
  const room=rooms.get(String(roomId||'').trim().toUpperCase());if(!room)return socket.emit('errorMessage','No encontramos esa sala.');if(room.status!=='waiting'||room.stage!=='lobby')return socket.emit('errorMessage','La selección de personajes ya comenzó.');if(room.players.length>=room.capacity)return socket.emit('errorMessage','La sala ya alcanzó el máximo de 6 participantes.');if(!name?.trim())return socket.emit('errorMessage','No encontramos el nombre de tu cuenta.');
  const player={id:randomUUID(),authUserId:socket.data.authUserId,socketId:socket.id,name:name.trim().slice(0,24),avatar:null,score:0,position:0,wildcards:1,online:true,answers:0,ready:false};for(const p of room.players)p.ready=false;room.players.push(player);socket.join(room.id);socket.data.roomId=room.id;socket.data.playerId=player.id;socket.emit('joined',{roomId:room.id,playerId:player.id});emit(room);
 });
 socket.on('rejoinRoom',({roomId,playerId}={})=>{const room=rooms.get(String(roomId||'').trim().toUpperCase());const player=room?.players.find(p=>p.id===playerId&&p.authUserId===socket.data.authUserId);if(!room||!player)return socket.emit('sessionExpired','No se pudo recuperar esta partida. Puede que la sala haya cerrado.');player.socketId=socket.id;player.online=true;socket.join(room.id);socket.data.roomId=room.id;socket.data.playerId=player.id;socket.emit('joined',{roomId:room.id,playerId:player.id,reconnected:true});emit(room);});
 socket.on('setTarget',({target}={})=>{const r=rooms.get(socket.data.roomId);if(!r||r.hostId!==socket.data.playerId||r.status!=='waiting'||r.stage!=='lobby')return;const n=Number(target);if(!Number.isInteger(n)||n<4||n>10)return socket.emit('errorMessage','La meta debe estar entre 4 y 10 puntos.');r.target=n;emit(r);});
 socket.on('setReady',({ready}={})=>{const r=rooms.get(socket.data.roomId);if(!r||r.status!=='waiting'||r.stage!=='lobby')return;const p=r.players.find(p=>p.id===socket.data.playerId);if(!p)return;p.ready=!!ready;emit(r);});
 socket.on('kickPlayer',({playerId:targetId}={})=>{const r=rooms.get(socket.data.roomId);if(!r||r.hostId!==socket.data.playerId||r.status!=='waiting'||!targetId||targetId===r.hostId)return;const target=r.players.find(p=>p.id===targetId);if(!target)return;io.to(target.socketId).emit('removedFromRoom');const targetSocket=io.sockets.sockets.get(target.socketId);targetSocket?.leave(r.id);if(targetSocket){targetSocket.data.roomId=null;targetSocket.data.playerId=null;}removePlayer(r,targetId);});
 socket.on('startCharacterSelection',()=>{const r=rooms.get(socket.data.roomId);if(!r||r.hostId!==socket.data.playerId||r.status!=='waiting'||r.stage!=='lobby')return;if(r.players.length<2)return socket.emit('errorMessage','Se necesita al menos otro participante para iniciar.');if(!r.players.every(p=>p.ready))return socket.emit('errorMessage','Todos deben marcar «Listo» antes de continuar.');r.stage='characters';r.characterDeadline=Date.now()+15000;for(const p of r.players)p.avatar=null;emit(r);});
 socket.on('selectCharacter',({avatar}={})=>{const r=rooms.get(socket.data.roomId);if(!r||r.stage!=='characters'||!r.characterDeadline||Date.now()>=r.characterDeadline)return;const p=r.players.find(p=>p.id===socket.data.playerId);if(!p||!avatarIds.has(avatar))return;if(r.players.some(other=>other.id!==p.id&&other.avatar===avatar))return socket.emit('errorMessage','Ese personaje ya está elegido. Selecciona otro.');p.avatar=avatar;emit(r);if(r.players.every(p=>p.avatar))finishCharacterSelection(r);});
 socket.on('rollDice',()=>{const r=rooms.get(socket.data.roomId);rollDiceForRoom(r,socket.data.playerId);});
 socket.on('movementComplete',()=>{const r=rooms.get(socket.data.roomId);if(!r||r.phase!=='moving'||r.players[r.turn]?.id!==socket.data.playerId)return;const p=r.players[r.turn];p.position=r.destination;r.destination=null;r.crossedStart=false;completeMovement(r);});
 socket.on('revealHint',()=>{const r=rooms.get(socket.data.roomId);if(!r||r.players[r.turn]?.id!==socket.data.playerId||!r.currentCard||r.phase!=='answer'||r.hintRevealed)return;const p=r.players[r.turn];if(!spendJoker(p,'hint'))return socket.emit('errorMessage','No tienes el comodín de pista.');r.hintRevealed=true;r.usedWildcards.push('hint');log(r,{type:'hint',playerId:socket.data.playerId,cardId:r.currentCard.id});emit(r);});
 socket.on('playWildcard',({type}={})=>{const r=rooms.get(socket.data.roomId);if(!r||r.players[r.turn]?.id!==socket.data.playerId||!r.currentCard||r.phase!=='answer')return;const p=r.players[r.turn];if(!jokerIds.includes(type))return socket.emit('errorMessage','Ese tipo de comodín no existe.');if(r.usedWildcards.includes(type))return socket.emit('errorMessage','Ya usaste ese comodín en esta pregunta.');
  const ownedJoker=Array.isArray(p.wildcards)?p.wildcards:[],universal=r.mode==='inicial';if(universal?!ownedJoker.length:!ownedJoker.includes(type))return socket.emit('errorMessage','No tienes un comodín disponible.');if(type==='hint'&&r.mode==='inicial')return socket.emit('errorMessage','La pista ya aparece en todas las tarjetas del modo Inicial.');const spend=()=>spendJoker(p,universal?ownedJoker[0]:type);
  if(type==='appeal'){const replacement=draw(r,r.currentCard.category,r.currentCard.difficulty);if(!replacement)return socket.emit('errorMessage','No hay otra pregunta inédita de la misma categoría y dificultad.');spend();r.usedWildcards.push(type);const old=r.currentCard.id;r.currentCard=replacement;r.durationSeconds=20;r.deadline=Date.now()+r.durationSeconds*1000;r.answers={};r.hintRevealed=r.mode==='inicial';r.hiddenOptions=[];r.secondChance=false;log(r,{type:'wildcard',wildcard:'appeal',playerId:p.id,discardedCard:old,newCard:replacement.id});emit(r);}
  else if(type==='hint'&&!r.hintRevealed){spend();r.usedWildcards.push(type);r.hintRevealed=true;log(r,{type:'hint',playerId:p.id,cardId:r.currentCard.id});emit(r);}
  else if(type==='double'&&!r.doubleActive){spend();r.usedWildcards.push(type);r.doubleActive=true;log(r,{type:'wildcard',wildcard:'double',playerId:p.id});emit(r);}
  else if(type==='extension'&&Date.now()<r.deadline){spend();r.usedWildcards.push(type);r.deadline+=15000;r.durationSeconds+=15;log(r,{type:'wildcard',wildcard:'extension',playerId:p.id});emit(r);}
  else if(type==='fifty'&&!r.hiddenOptions.length){spend();r.usedWildcards.push(type);r.hiddenOptions=r.currentCard.options.filter(o=>o.key!==r.currentCard.correctOption).slice(0,2).map(o=>o.key);log(r,{type:'wildcard',wildcard:'fifty',playerId:p.id});emit(r);}
  else if(type==='second'&&!r.secondChance){spend();r.usedWildcards.push(type);r.secondChance=true;log(r,{type:'wildcard',wildcard:'second',playerId:p.id});emit(r);}
  else socket.emit('errorMessage','Ese comodín ya se usó o no está disponible.');
 });
 socket.on('submitAnswer',({option}={})=>{const r=rooms.get(socket.data.roomId);if(!r||r.players[r.turn]?.id!==socket.data.playerId||!r.currentCard||r.phase!=='answer'||Date.now()>r.deadline)return;const key=String(option||'').toUpperCase();if(!r.currentCard.options.some(o=>o.key===key))return socket.emit('errorMessage','Selecciona una opción válida.');const p=r.players[r.turn];r.answers[p.id]=key;if(key!==r.currentCard.correctOption&&r.secondChance){r.secondChance=false;r.latest={correct:false,text:'Respuesta incorrecta. Tienes un último intento.',playerId:p.id};emit(r);return;}reveal(r,key===r.currentCard.correctOption,'answer_key');});
 socket.on('abandonTurn',()=>{const r=rooms.get(socket.data.roomId);if(!r||r.players[r.turn]?.id!==socket.data.playerId||r.phase!=='answer')return;r.answers[r.players[r.turn].id]='abandon';reveal(r,false,'abandon');});
 socket.on('vote',({targetId,correct}={})=>{const r=rooms.get(socket.data.roomId);if(!r||r.phase!=='vote'||!r.players.some(p=>p.id===socket.data.playerId)||socket.data.playerId===r.actorId)return;r.votes[socket.data.playerId]={targetId,correct:!!correct};const eligible=r.players.filter(p=>p.id!==r.actorId);if(eligible.every(p=>r.votes[p.id])){const yes=Object.values(r.votes).filter(v=>v.correct).length;reveal(r,yes>eligible.length/2,'majority_vote');}else emit(r);});
 socket.on('advanceTurn',()=>{const r=rooms.get(socket.data.roomId);if(!r||r.status!=='playing'||r.phase!=='reveal')return;const caller=socket.data.playerId;if(caller!==r.hostId&&caller!==r.players[r.turn]?.id)return;if(r.pendingWinner){r.winner=r.pendingWinner;r.pendingWinner=null;finish(r);return;}nextPlayer(r);});
 socket.on('leaveRoom',()=>{const r=rooms.get(socket.data.roomId);if(!r)return;removePlayer(r,socket.data.playerId);socket.leave(r.id);socket.data.roomId=null;socket.data.playerId=null;});
 socket.on('disconnect',()=>{const r=rooms.get(socket.data.roomId);if(!r)return;const p=r.players.find(p=>p.id===socket.data.playerId);if(!p||p.socketId!==socket.id)return;p.online=false;emit(r);});
});
setInterval(()=>{for(const r of rooms.values()){if(r.stage==='characters'&&r.characterDeadline&&Date.now()>=r.characterDeadline){finishCharacterSelection(r,true);continue;}if(r.status!=='playing')continue;if(r.phase==='moving'&&r.moveDeadline&&Date.now()>r.moveDeadline){if(Number.isInteger(r.destination))r.players[r.turn].position=r.destination;r.destination=null;r.crossedStart=false;completeMovement(r);continue;}if(r.deadline&&Date.now()>r.deadline&&r.phase==='answer')reveal(r,false,'timeout');}},500).unref();
setInterval(()=>{for(const [id,r] of rooms)if(r.status==='finished'||Date.now()-Date.parse(r.seedAt)>6*60*60*1000)rooms.delete(id);},60000).unref();
const port=process.env.PORT||3000;server.listen(port,'0.0.0.0',()=>console.log(`LegalPlay local prototype at http://localhost:${port}`));
