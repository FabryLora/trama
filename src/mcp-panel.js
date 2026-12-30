import { buildProposal, describeCard, readPage } from './mcp-board.js';
import { cardLabels, uid } from './model.js';
import { escapeHTML as html } from './views.js';


function diagram(plan) {
  const ids = new Set([...plan.added.map(c => c.id),...plan.edits.map(e => e.after.id),
    ...plan.groups.flatMap(g => g.members),...plan.arrows.flatMap(a => [a.after.from,a.after.to])]);
  if (ids.size < 2 || ids.size > 60) return '';
  const cards = plan.cards.filter(c => ids.has(c.id));
  const height = c => plan.heights.get(c.id) || c.frameHeight || 140;
  const index = new Map(cards.map(c => [c.id,c]));
  function bounds(items) {
    const left = Math.min(...items.map(c => c.x)) - 16;
    const top = Math.min(...items.map(c => c.y)) - 54;
    const right = Math.max(...items.map(c => c.x + c.width)) + 16;
    const bottom = Math.max(...items.map(c => c.y + height(c))) + 16;
    return {left,top,width:right-left,height:bottom-top};
  }
  const box = bounds(cards);
  const text = (x,y,label,length) => `<text x="${x}" y="${y}">${html(label.slice(0,length))}</text>`;
  const groups = plan.groups.map(frame => {
    const b = bounds(frame.members.map(id => index.get(id)));
    return `<rect class="mcp-frame" x="${b.left}" y="${b.top}" width="${b.width}" height="${b.height}" rx="12"/>
      ${text(b.left+16,b.top+33,frame.name,23)}`;
  }).join('');
  const wires = plan.arrows.map(({after}) => {
    const a = index.get(after.from), b = index.get(after.to);
    const x = a.x+a.width/2, y = a.y+height(a)/2;
    const dx = b.x + b.width/2 - x, dy = b.y + height(b)/2 - y;
    const ratio = Math.max(0,1-Math.min(b.width/(2*Math.abs(dx)),height(b)/(2*Math.abs(dy))));
    return `<path d="M${x} ${y} L${x+dx*ratio} ${y+dy*ratio}" stroke="${after.color || 'currentColor'}" stroke-width="4" marker-end="url(#mcp-end)"/>`;
  }).join('');
  return `<svg class="mcp-diagram" viewBox="${box.left-12} ${box.top-12} ${box.width+24} ${box.height+24}" role="img" aria-label="Distribución aproximada de las tarjetas propuestas">
    <defs><marker id="mcp-end" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L6 3L0 6Z" fill="currentColor"/></marker></defs>
    ${groups}${wires}
    ${cards.map(c => `<rect x="${c.x}" y="${c.y}" width="${c.width}" height="${height(c)}" fill="${c.background || 'var(--surface)'}" stroke="${c.topLine || 'var(--border-strong)'}" stroke-width="3"/>
      ${text(c.x+10,c.y+Math.min(32,height(c)*.75),c.title || c.body || cardLabels[c.type],Math.floor(c.width/14))}`).join('')}
  </svg>`;
}

function review(plan, original) {
  const cards = new Map(plan.cards.map(c => [c.id,c]));
  const names = id => html(cards.get(id)?.title || cards.get(id)?.body?.slice(0,60) || cardLabels[cards.get(id)?.type]);
  const group = (frames,id) => frames?.find(f => f.members.includes(id))?.name;
  function details(c,frames) {
    const {id,type,title,...props} = describeCard(c);
    props.marco = group(frames,id);
    const fields = {x:'X',y:'Y',width:'Ancho',frameHeight:'Alto',background:'Fondo',topLine:'Línea',body:'Texto',date:'Fecha',
      done:'Completada',language:'Lenguaje',color:'Color',url:'Enlace',marco:'Marco'};
    const info = Object.entries(props).filter(([,v]) => v !== undefined && typeof v !== 'object')
      .map(([k,v]) => `<div><b>${fields[k] || k}</b> ${html(String(v))}</div>`).join('');
    const tasks = c.tasks?.map(t => `<div>${t.done ? '✓' : '○'} ${html(t.text)}
      ${t.subtasks?.map(s => `<div>↳ ${s.done ? '✓' : '○'} ${html(s.text)}</div>`).join('') || ''}</div>`).join('');
    const rows = c.rows?.map(row => `<div>${row.map(html).join(' · ')}</div>`).join('');
    const questions = c.questions?.map(q => `<div>${html(q.label)} · ${html(q.kind)}</div>`).join('');
    const colors = c.colors?.map(hex => `<i style="background:${hex}">${html(hex)}</i>`).join('');
    const fieldsText = c.fields?.map(f => `<div>${html(f.name)} · ${html(f.value)}</div>`).join('');
    return `<article><small>${cardLabels[type]}</small><strong>${html(title)}</strong>
      ${info}${tasks || rows || questions || colors || fieldsText || ''}</article>`;
  }
  function arrow(edge) {
    return `<article><strong>${names(edge.from)} → ${names(edge.to)}</strong>
      ${html(edge.label)} · ${html(edge.color || 'Automático')} · Grosor ${edge.thickness} · Punta ${edge.tipSize}</article>`;
  }
  const section = (name,rows) => rows.length ? `<h3>${name} · ${rows.length}</h3>${rows.join('')}` : '';
  return `<div class="mcp-review"><small>${html(original.title)} · Propuesta externa</small>
    <p>${html(plan.summary)}</p>
    ${diagram(plan)}
    ${section('Marcos nuevos',plan.groups.map(f => `<article><strong>${html(f.name)}</strong>${f.members.map(names).join(' · ')}</article>`))}
    ${section('Flechas',plan.arrows.map(a => a.before ? `<div class="mcp-pair">${arrow(a.before)}${arrow(a.after)}</div>` : arrow(a.after)))}
    ${section('Tarjetas nuevas',plan.added.map(c => details(c,plan.frames)))}
    ${section('Cambios · antes y después',plan.edits.map(e =>
      `<div class="mcp-pair">${details(e.before,original.frames)}${details(e.after,plan.frames)}</div>`))}
    <p>Al reemplazar texto enriquecido se actualiza su formato. Las tarjetas agrupadas pasan al marco indicado.</p>
    <div class="dialog-actions">
      <button class="button button-subtle" data-reject>Descartar</button>
      <button class="button button-primary" data-approve>Aplicar cambios</button>
    </div></div>`;
}

export function setupMcp(api, activeBoard, showDialog, measure, apply, toast) {
  const dialog = document.getElementById('dialog');
  const indicator = document.getElementById('mcp-indicator');
  let shared, revision, stamp, pending, timer;
  const history = new Map();

  function sync() {
    if (shared && activeBoard() !== shared) {
      // Undo/redo reconstructs the board object while preserving its identity.
      if (shared.id !== activeBoard()?.id) return stop();
      shared = activeBoard();
      stamp = undefined;
    }
  }

  function stop() {
    if (!shared && !pending) return;
    endSession();
  }

  function endSession() {
    shared = pending = stamp = undefined;
    clearTimeout(timer);
    history.clear();
    indicator.hidden = true;
    void api.mcp('mcpClose').catch(console.error);
  }

  function settings() {
    if (!activeBoard()) return;
    if (shared) { stop(); toast('Se dejó de compartir el tablero.'); return; }
    const board = activeBoard();
    showDialog('Compartir por MCP',`<p>Permití que los clientes MCP locales lean «${html(board.title)}» y propongan cambios mientras lo tengas abierto.</p>
      <p>Se comparte el texto de las tarjetas, incluso las bloqueadas, su posición, los marcos y las flechas. Se excluyen archivos, rutas y respuestas de formularios. El cliente que elijas puede enviar datos a su proveedor de IA.</p>
      <p>Revisá cada propuesta en Trama. Podés cortar el acceso con el botón MCP de arriba o al salir del tablero.</p>
      <details class="mcp-help"><summary>Conectar un cliente MCP local</summary>
        <p>En Codex, ejecutá el comando en PowerShell y abrí un chat nuevo. Si movés o renombrás el ejecutable, actualizá su ruta en la configuración de MCP.</p>
        <button type="button" class="button button-subtle" data-copy-command>Copiar comando para Codex</button>
        <p>En otros clientes usá el transporte stdio con este ejecutable y el argumento <code>--mcp</code>.</p>
      </details>
      <div class="dialog-actions"><button class="button button-subtle" data-action="close-dialog">Cancelar</button>
      <button class="button button-primary" data-share>Compartir este tablero</button></div>`);
    const copy = dialog.querySelector('[data-copy-command]');
    copy.onclick = async () => {
      try {
        const exe = await api.mcp('mcpCommand');
        await api.copyCode("codex mcp add trama -- '" + exe.replaceAll("'","''") + "' --mcp");
        copy.textContent = 'Comando copiado';
      } catch { copy.textContent = 'No se pudo copiar el comando'; }
    };
    const button = dialog.querySelector('[data-share]');
    button.onclick = async () => {
      button.disabled = true;
      try {
        await api.mcp('mcpOpen');
        if (activeBoard() !== board || !dialog.open || !button.isConnected) return endSession();
        shared = board;
        indicator.hidden = false;
        dialog.close();
        void poll(board.id);
      } catch (error) {
        button.disabled = false;
        toast(error.message);
      }
    };
  }

  function fingerprint(board) {
    return JSON.stringify([board.title,board.description,board.cards.map(describeCard),board.frames,board.connections,board.design]);
  }

  function process(request,id) {
    const args = request?.arguments || {};
    if (!(request?.expires >= Date.now())) throw Error('Pedido vencido.');
    if (request.name === 'trama_proposal_status') {
      return history.get(args.proposalId) || {status:'unknown'};
    }
    const signature = fingerprint(shared);
    if (signature !== stamp) {
      stamp = signature;
      revision = uid();
    }
    if (request.name === 'trama_read_board') return readPage(shared,revision,args);
    if (request.name !== 'trama_preview_changes') throw Error('Herramienta desconocida.');
    if (dialog.open || pending || document.querySelector('dialog[open]')) throw Error('Cerrá la ventana de diálogo actual y reintentá.');
    if (args.revision !== revision) throw Error('El tablero cambió. Leelo de nuevo.');
    const board = shared;
    const plan = buildProposal(board,args,measure);
    const markup = review(plan,board);
    showDialog('Vista previa · MCP',markup);
    const status = {proposalId:id,status:'pending'};
    history.set(id,status);
    if (history.size > 40) history.delete(history.keys().next().value);
    pending = id;
    dialog.scrollTop = 0;
    dialog.addEventListener('close',() => {
      if (status.status === 'pending') status.status = 'rejected';
      pending = null;
    },{once:true});
    dialog.querySelector('[data-reject]').onclick = () => dialog.close();
    dialog.querySelector('[data-reject]').focus({preventScroll:true});
    const approve = dialog.querySelector('[data-approve]');
    approve.onclick = () => {
      if (shared !== board || activeBoard() !== board || pending !== id || status.status !== 'pending') {
        dialog.close();
        return;
      }
      try {
        if (fingerprint(board) !== signature) throw Error('El tablero cambió. Pedí otra propuesta.');
        apply(board,plan);
        status.status = 'applied';
        status.ids = plan.aliases;
        dialog.close();
      } catch (error) {
        status.status = 'stale';
        approve.disabled = true;
        approve.textContent = 'Propuesta vencida';
        toast(error.message);
      }
    };
    return {...status, message:'Esperando confirmación en Trama.',created:plan.added.length, edited:plan.edits.length, frames:plan.groups.length, arrows:plan.arrows.length};
  }

  async function poll(boardId) {
    if (shared?.id !== boardId) return;
    try {
      const packet = await api.mcp('mcpNext');
      if (shared?.id !== boardId) return;
      if (packet) {
        let result;
        try { result = process(packet.request,packet.id); }
        catch (error) { result = {error:error.message}; }
        await api.mcp('mcpReply',{id:packet.id,result});
      }
      if (shared?.id === boardId) timer = setTimeout(() => poll(boardId),packet ? 50 : 500);
    } catch (error) {
      if (shared?.id === boardId) {
        stop();
        toast('Se interrumpió MCP. Volvé a compartir el tablero.');
      }
    }
  }
  return { sync, settings, stop };
}
