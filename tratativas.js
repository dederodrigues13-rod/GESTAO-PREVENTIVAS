// =====================================================================
// Tratativas: o plano de ação de um problema que se repete nas corretivas.
// Problema (máquina + sistema + chamados do SM) → por que aconteceu →
// o que foi feito (ações, compras, evidências) → funcionou? (chamados
// 90 dias antes × 90 dias depois da última ação) → o que muda daqui pra frente.
// Só a gestão cria e edita (a análise é dela); todos podem ler.
// =====================================================================
import { porCodigo, MAQUINAS } from './dados.js';
import { tratativas, salvarTratativa, excluirTratativa, statusTratativa, corretivas, urlFoto } from './store.js';
import { SISTEMAS, FORNOS_GERAL, SEM_MAQUINA, fechado, horasParada } from './corretivas-regras.js';
import { botaoFoto, tirarFoto, miniaturas, carregarMiniaturas } from './fotos.js';
import { pdfDeHtml, salvarArquivo } from './relatorio.js';
import { esc, ic, dataBR, toast, esqueleto, abrirModal } from './ui.js';

export const JANELA_EF = 90;   // dias para ver se funcionou
export const ST_TRAT = {
  aberta: { nome: 'Aberta', cor: '#ff5a36', sub: 'sem ação feita ainda' },
  andamento: { nome: 'Em andamento', cor: '#5aa2ff', sub: 'ações sendo feitas' },
  eficacia: { nome: 'Ver se funcionou', cor: '#f0a93b', sub: `${JANELA_EF} dias depois da última ação` },
  encerrada: { nome: 'Funcionou ✓', cor: '#4cc38a', sub: 'encerradas' },
};
const SIS = [...SISTEMAS.map(([n]) => n), 'Outros / máquina'];
const MES_C = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const nomeMaqT = (c) => (c === FORNOS_GERAL ? 'Fornos (geral)' : c === SEM_MAQUINA ? 'Sem máquina' : c);
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const diaDe = (ts) => (ts || '').slice(0, 10);
const hrs = (h) => `${Math.round(h)} h`;
const ehPL = (c) => /parada/i.test(c.prioridade || '');
const acoesValidas = (t) => (t.acoes || []).filter((a) => a.o?.trim());
const diasEntre = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);

// dia em que a última ação foi feita (só quando todas estão feitas)
export function fimDasAcoes(t) {
  const ac = acoesValidas(t);
  if (!ac.length || ac.some((a) => a.status !== 'feita')) return null;
  return ac.map((a) => a.feita_em || '').sort().at(-1) || null;
}
// chamados do mesmo problema (máquina + sistema) antes e depois da última ação
export function eficaciaAuto(t, todas, h = hoje()) {
  const d0 = fimDasAcoes(t); if (!d0) return null;
  const base = todas.filter((c) => c.maquina === t.maquina && (!t.sistema || c.sistema === t.sistema));
  const fimDepois = somaDias(d0, JANELA_EF);
  const antes = base.filter((c) => { const d = diaDe(c.abertura); return d >= somaDias(d0, -JANELA_EF) && d < d0; }).length;
  const depois = base.filter((c) => { const d = diaDe(c.abertura); return d >= d0 && d < fimDepois && d <= h; }).length;
  const passados = Math.min(JANELA_EF, Math.max(0, diasEntre(d0, h)));
  return { d0, antes, depois, passados, faltam: JANELA_EF - passados, queda: antes ? Math.round((depois - antes) / antes * 100) : null };
}
// "13 → 1 (▼ 92%)", avisando quando a verificação foi antes dos 90 dias
export const txtEf = (e) => (e?.antes == null ? '' : `${e.antes} → ${e.depois}${e.queda != null ? ` (${e.queda < 0 ? '▼' : '▲'} ${Math.abs(e.queda)}%)` : ''}${e.dias != null && e.dias < JANELA_EF ? ` em ${e.dias} ${e.dias === 1 ? 'dia' : 'dias'}` : ''}`);
export const statusDe = (t) => (t.status === 'encerrada' ? 'encerrada' : statusTratativa(t));
export const chipStatus = (t) => { const s = statusDe(t); return `<span class="tr-st" style="--c:${ST_TRAT[s].cor}">${ST_TRAT[s].nome}</span>${t.eficacia?.eficaz === false && s !== 'encerrada' ? ' <span class="tr-st" style="--c:#ff5a36">não funcionou, nova ação</span>' : ''}`; };
// a tratativa mais recente de uma máquina (e sistema, se der)
export const tratativaDe = (lista, maquina, sistema) => lista.find((t) => t.maquina === maquina && (!sistema || t.sistema === sistema)) || null;

// abrir a ficha de uma tratativa nova, já preenchida
export function novaTratativa({ maquina = '', sistema = '', chamados = [], titulo = '' } = {}) {
  try { sessionStorage.setItem('prev-trat-nova', JSON.stringify({ maquina, sistema, chamados, titulo })); } catch (e) { /* ok */ }
  location.hash = '#t-nova';
}

// ---------- lista ----------
export async function telaTratativas(el, { gestao } = {}) {
  el.innerHTML = esqueleto('Carregando tratativas');
  let lista, todas;
  try { [lista, todas] = await Promise.all([tratativas(true), corretivas()]); } catch (e) { el.innerHTML = `<div class="pag"><p class="aviso aviso-red">${ic('alert')}<span>${esc(e?.message || e)}</span></p></div>`; return; }
  const st = { s: 'todas', maq: '' };
  const desenhar = () => {
    const cont = Object.fromEntries(Object.keys(ST_TRAT).map((k) => [k, lista.filter((t) => statusDe(t) === k).length]));
    const enc = lista.filter((t) => statusDe(t) === 'encerrada').map((t) => t.eficacia?.queda).filter((q) => q != null);
    const vis = lista.filter((t) => (st.s === 'todas' || statusDe(t) === st.s) && (!st.maq || t.maquina === st.maq));
    const maqs = [...new Set(lista.map((t) => t.maquina))].sort();
    el.innerHTML = `<div class="pag">
      <div class="pag-topo pag-topo-acao"><div><h1 class="tit">Tratativas</h1><p class="sub">Problemas das corretivas com plano de ação: por que aconteceu, o que foi feito e se funcionou (${JANELA_EF} dias depois)</p></div>
        ${gestao ? `<button type="button" class="btn btn-pri" data-nova>${ic('plus')} Nova tratativa</button>` : ''}</div>
      <div class="tr-kpis">${Object.entries(ST_TRAT).map(([k, s]) => `<div class="kpi2" style="border-top:4px solid ${s.cor}"><div class="kpi2-topo"><span>${k === 'encerrada' ? 'Funcionaram' : s.nome}</span></div><b class="kpi2-val">${cont[k]}</b><small>${k === 'encerrada' && enc.length ? `média ${enc.reduce((a, b) => a + b, 0) / enc.length < 0 ? '▼' : '▲'} ${Math.abs(Math.round(enc.reduce((a, b) => a + b, 0) / enc.length))}% nos chamados` : s.sub}</small></div>`).join('')}</div>
      <div class="corr-filtros"><div class="ma-abas"><button type="button" class="chip ${st.s === 'todas' ? 'on' : ''}" data-s="todas">Todas ${lista.length}</button>${Object.entries(ST_TRAT).map(([k, s]) => `<button type="button" class="chip ${st.s === k ? 'on' : ''}" data-s="${k}">${k === 'encerrada' ? 'Encerradas' : s.nome} ${cont[k]}</button>`).join('')}</div>
        ${maqs.length > 1 ? `<select class="campo campo-sm" data-maqf aria-label="Máquina"><option value="">Todas as máquinas</option>${maqs.map((m) => `<option ${m === st.maq ? 'selected' : ''} value="${esc(m)}">${esc(nomeMaqT(m))}</option>`).join('')}</select>` : ''}</div>
      ${!lista.length ? `<section class="bloco vazio-corr"><h2>Nenhuma tratativa ainda</h2><p class="sub">Em <b>Corretivas</b>, clique numa barra do Pareto e use <b>Tratar este problema</b> na máquina, ou clique em <b>Nova tratativa</b>.</p></section>` : ''}
      <div class="tr-lista">${vis.map((t) => cartao(t, todas)).join('') || (lista.length ? '<p class="vazio-p">Nenhuma tratativa neste filtro.</p>' : '')}</div>
    </div>`;
    el.querySelector('[data-nova]')?.addEventListener('click', () => novaTratativa());
    el.querySelectorAll('[data-s]').forEach((b) => { b.onclick = () => { st.s = b.dataset.s; desenhar(); }; });
    const mf = el.querySelector('[data-maqf]'); if (mf) mf.onchange = () => { st.maq = mf.value; desenhar(); };
  };
  desenhar();
}
function cartao(t, todas) {
  const s = statusDe(t), ac = acoesValidas(t), feitas = ac.filter((a) => a.status === 'feita').length, ef = eficaciaAuto(t, todas);
  const lig = todas.filter((c) => (t.chamados || []).includes(c.os));
  const prog = s === 'encerrada' ? `encerrada ${t.encerrada_em ? dataBR(diaDe(t.encerrada_em)) : ''}${t.eficacia?.por ? ` por ${esc(t.eficacia.por)}` : ''}`
    : s === 'eficacia' && ef ? `${feitas} de ${ac.length} ações feitas · ${ef.faltam ? `faltam ${ef.faltam} dias` : 'pronta para verificar'}`
    : ac.length ? `${feitas} de ${ac.length} ações feitas` : 'nenhuma ação ainda';
  const pct = s === 'encerrada' ? 100 : s === 'eficacia' && ef ? Math.round(ef.passados / JANELA_EF * 100) : ac.length ? Math.round(feitas / ac.length * 100) : 0;
  return `<a class="tr-card" href="#t-${t.id}" style="--c:${ST_TRAT[s].cor}">
    <div><b class="tr-maq">${esc(nomeMaqT(t.maquina))}</b><small>${esc(t.sistema || 'sem sistema')}</small></div>
    <div><b>${esc(t.titulo)}</b><small>${lig.length} chamados${lig.filter(ehPL).length ? ` · ${lig.filter(ehPL).length} parada de linha` : ''}${t.eficacia?.antes != null && s === 'encerrada' ? ` · chamados ${txtEf(t.eficacia)}` : ''} · aberta ${dataBR(diaDe(t.aberta_em))}</small></div>
    <div class="tr-prog"><span>${prog}</span><i><b style="width:${pct}%"></b></i></div>
    <div class="tr-card-st">${chipStatus(t)}</div></a>`;
}

// ---------- ficha ----------
export async function telaTratativa(el, id, { gestao, quem = '', gerente = false } = {}) {
  el.innerHTML = esqueleto('Abrindo a tratativa');
  let lista, todas;
  try { [lista, todas] = await Promise.all([tratativas(), corretivas()]); } catch (e) { el.innerHTML = `<div class="pag"><p class="aviso aviso-red">${ic('alert')}<span>${esc(e?.message || e)}</span></p></div>`; return; }
  let t;
  if (id === 'nova') {
    if (!gestao) { el.innerHTML = '<div class="pag"><p class="aviso">Só a gestão abre tratativas.</p></div>'; return; }
    let pre = {}; try { pre = JSON.parse(sessionStorage.getItem('prev-trat-nova') || '{}'); } catch (e) { /* ok */ }
    t = { maquina: pre.maquina || '', sistema: pre.sistema || '', titulo: pre.titulo || '', descricao: '', chamados: pre.chamados || [], causa: '', porques: [], acoes: [], fotos: [], licao: '', aberta_por: quem, status: 'aberta' };
  } else {
    t = lista.find((x) => x.id === id) || (await tratativas(true)).find((x) => x.id === id);
    if (!t) { el.innerHTML = `<div class="pag"><p class="aviso aviso-red">${ic('alert')}<span>Tratativa não encontrada.</span></p><a class="btn btn-sec" href="#tratativas">Voltar</a></div>`; return; }
    t = JSON.parse(JSON.stringify(t));
  }
  t.porques = Array.isArray(t.porques) ? t.porques : []; while (t.porques.length < 5) t.porques.push({ p: '', r: '' });
  t.fotos = Array.isArray(t.fotos) ? t.fotos : []; t.acoes = Array.isArray(t.acoes) ? t.acoes : [];
  const ed = gestao;
  let verTodos = false;
  const dis = ed ? '' : 'disabled';
  let fila = Promise.resolve(), timer = null;
  const marcar = (txt, cls = '') => { const m = el.querySelector('[data-salvo]'); if (m) { m.textContent = txt; m.className = `tr-salvo ${cls}`; } };
  const salvar = () => {
    if (!ed) return fila;
    clearTimeout(timer);
    if (!t.maquina || !t.titulo.trim()) { marcar('Escolha a máquina e escreva o problema para salvar', 'aviso'); return fila; }
    marcar('Salvando…');
    fila = fila.then(async () => {
      const limpo = { ...t, porques: t.porques.filter((q) => q.p?.trim() || q.r?.trim()), status: t.status === 'encerrada' ? 'encerrada' : statusTratativa(t) };
      const salvo = await salvarTratativa(limpo);
      if (!t.id) { t.id = salvo.id; t.aberta_em = salvo.aberta_em; history.replaceState(null, '', `#t-${salvo.id}`); try { sessionStorage.removeItem('prev-trat-nova'); } catch (e) { /* ok */ } }
      t.status = salvo.status; marcar('Salvo ✓', 'ok');
      el.querySelector('[data-stepper]')?.replaceWith(htmlEl(stepper()));
      const ch = el.querySelector('[data-chip]'); if (ch) ch.innerHTML = chipStatus(t);
    }).catch((e) => { marcar('Não salvou: ' + (e?.message || e), 'erro'); });
    return fila;
  };
  const agendar = () => { if (!ed) return; marcar('Alterado…'); clearTimeout(timer); timer = setTimeout(salvar, 1000); };
  const htmlEl = (h) => { const d = document.createElement('div'); d.innerHTML = h; return d.firstElementChild; };

  const stepper = () => {
    const ac = acoesValidas(t), feitas = ac.filter((a) => a.status === 'feita').length, ef = eficaciaAuto(t, todas);
    const p = [
      ['O problema', `${(t.chamados || []).length} chamados ligados`, t.titulo.trim() && (t.chamados || []).length ? 'ok' : 'at'],
      ['Por que aconteceu', t.causa?.trim() ? 'causa encontrada' : 'falta a causa', t.causa?.trim() ? 'ok' : (t.titulo.trim() ? 'at' : 'no')],
      ['O que foi feito', ac.length ? `${feitas} de ${ac.length} ações feitas` : 'nenhuma ação', ac.length && feitas === ac.length ? 'ok' : ac.length ? 'at' : 'no'],
      ['Funcionou?', t.status === 'encerrada' ? 'sim, encerrada' : ef ? (ef.faltam ? `faltam ${ef.faltam} dias` : 'pronta para verificar') : `conta ${JANELA_EF} dias depois`, t.status === 'encerrada' ? 'ok' : ef ? 'at' : 'no'],
      ['O que muda', t.licao?.trim() ? 'lição registrada' : 'lição aprendida', t.licao?.trim() ? 'ok' : 'no'],
    ];
    return `<div class="tr-steps" data-stepper>${p.map(([n, s, e], i) => `<a href="#" data-ir="${i + 1}" class="tr-step tr-step-${e}"><b>${e === 'ok' ? '✓' : i + 1}</b><span>${n}<small>${s}</small></span></a>`).join('')}</div>`;
  };
  const base = () => todas.filter((c) => c.maquina === t.maquina && (!t.sistema || c.sistema === t.sistema));
  const grafico = () => {
    const h = hoje(); const ms = []; let a = +h.slice(0, 4), m = +h.slice(5, 7);
    for (let i = 0; i < 7; i++) { ms.unshift(`${a}-${String(m).padStart(2, '0')}`); m--; if (!m) { m = 12; a--; } }
    const b = base(), v = ms.map((k) => b.filter((c) => diaDe(c.abertura).startsWith(k)).length), mx = Math.max(1, ...v);
    return `<div class="tr-graf">${ms.map((k, i) => `<div><b>${v[i]}</b><span style="height:${v[i] / mx * 100}%" class="${i === 6 ? 'at' : ''}"></span><small class="${i === 6 ? 'at' : ''}">${MES_C[+k.slice(5) - 1]}</small></div>`).join('')}</div>`;
  };
  const secChamados = () => {
    const lig = new Set(t.chamados || []);
    const cand = base().filter((c) => diaDe(c.abertura) >= somaDias(hoje(), -120));
    const extra = todas.filter((c) => lig.has(c.os) && !cand.includes(c));
    const tudo = [...cand, ...extra].sort((x, y) => (lig.has(y.os) - lig.has(x.os)) || String(y.abertura).localeCompare(String(x.abertura)));
    const l = verTodos ? tudo : tudo.slice(0, 10);
    const ligL = todas.filter((c) => lig.has(c.os));
    return `<div class="tr-num"><span><b>${ligL.length}</b> chamados ligados</span><span><b class="tr-pl">${ligL.filter(ehPL).length}</b> parada de linha</span><span><b>${hrs(ligL.reduce((s, c) => s + horasParada(c), 0))}</b> em chamado</span></div>
      <div class="corr-tab-box"><table class="corr-tab corr-lista"><thead><tr><th></th><th>OM</th><th>Máquina</th><th>Abertura</th><th>Assunto</th><th>Prioridade</th><th>Tempo</th></tr></thead><tbody>
      ${l.map((c) => `<tr class="${lig.has(c.os) ? '' : 'tr-fora'}"><td><input type="checkbox" data-ch="${c.os}" ${lig.has(c.os) ? 'checked' : ''} ${dis} aria-label="Ligar a OM ${c.os}"></td><td class="corr-os">${c.os}</td><td>${esc(nomeMaqT(c.maquina))}</td><td>${dataBR(diaDe(c.abertura))}</td><td>${esc(c.assunto)}<small class="muted">${esc(c.sistema || '')}</small></td>
        <td>${ehPL(c) ? '<span class="tr-pl">Parada de linha</span>' : esc(c.prioridade || '–')}</td><td>${hrs(horasParada(c))}${fechado(c) ? '' : ' <small class="muted">aberto</small>'}</td></tr>`).join('') || `<tr><td colspan="7" class="muted">${t.maquina ? 'Nenhum chamado desta máquina e sistema nos últimos 120 dias.' : 'Escolha a máquina para ver os chamados.'}</td></tr>`}
      </tbody></table></div>
      ${tudo.length > 10 ? `<button type="button" class="link" data-vertodos>${verTodos ? 'Mostrar menos' : `Mostrar todos os ${tudo.length} chamados${tudo.length > ligL.length ? ` (${tudo.length - ligL.length} não ligados, para marcar)` : ''}`}</button>` : ''}
      ${ed ? `<div class="tr-addom"><input class="campo campo-sm" data-addom inputmode="numeric" placeholder="Nº da OM" aria-label="Número da OM para ligar"><button type="button" class="btn btn-sec btn-sm" data-addom-ok>${ic('plus')} Ligar outro chamado</button></div>` : ''}`;
  };
  const secAcoes = () => `<div class="corr-tab-box"><table class="corr-tab tr-acoes"><thead><tr><th>Feita</th><th>Ação</th><th>Quem</th><th>Prazo</th><th>RC / pedido / OM</th><th>Situação</th>${ed ? '<th></th>' : ''}</tr></thead><tbody>
    ${t.acoes.map((a, i) => `<tr class="${a.status === 'feita' ? 'tr-feita' : ''}"><td><input type="checkbox" data-feita="${i}" ${a.status === 'feita' ? 'checked' : ''} ${dis} aria-label="Ação ${i + 1} feita"></td>
      <td><input class="campo campo-sm" data-ac="${i}:o" value="${esc(a.o || '')}" placeholder="O que fazer (ex.: comprar válvula nova)" ${dis}></td>
      <td><input class="campo campo-sm" data-ac="${i}:quem" value="${esc(a.quem || '')}" placeholder="Quem" ${dis}></td>
      <td><input class="campo campo-sm" type="date" data-ac="${i}:prazo" value="${esc(a.prazo || '')}" ${dis}></td>
      <td><input class="campo campo-sm" data-ac="${i}:ref" value="${esc(a.ref || '')}" placeholder="RC 45872" ${dis}></td>
      <td>${a.status === 'feita' ? `<span class="tr-st" style="--c:#4cc38a">Feita ${a.feita_em ? dataBR(a.feita_em).slice(0, 5) : ''}</span>` : a.prazo && a.prazo < hoje() ? '<span class="tr-st" style="--c:#ff5a36">Atrasada</span>' : '<span class="tr-st" style="--c:#8a929c">Aberta</span>'}</td>
      ${ed ? `<td><button type="button" class="icone" data-rmac="${i}" aria-label="Tirar a ação ${i + 1}">${ic('x')}</button></td>` : ''}</tr>`).join('') || `<tr><td colspan="${ed ? 7 : 6}" class="muted">Nenhuma ação ainda.</td></tr>`}
    </tbody></table></div>${ed ? `<button type="button" class="btn btn-sec btn-sm" data-addac>${ic('plus')} Ação</button>` : ''}`;
  const secFotos = () => `<div class="tr-fotos">${t.fotos.map((f, i) => `<figure>${miniaturas([f.p], ed)}<input class="campo campo-sm" data-leg="${i}" value="${esc(f.leg || '')}" placeholder="O que mostra a foto" ${dis}></figure>`).join('')}
    ${ed ? `<div class="tr-foto-add">${botaoFoto('data-trfoto', 'Foto da evidência')}<small class="muted">peça antiga, RC, nota, peça nova instalada…</small></div>` : t.fotos.length ? '' : '<p class="muted">Sem evidências.</p>'}</div>`;
  const secEficacia = () => {
    const ef = eficaciaAuto(t, todas), e = t.eficacia;
    if (t.status === 'encerrada') return `<div class="tr-ef-fim"><b>Funcionou.</b> ${e?.antes != null ? `${JANELA_EF} dias antes: <b>${e.antes}</b> chamados → depois: <b>${e.depois}</b> (${txtEf(e)}). ` : ''}Verificado por <b>${esc(e?.por || '—')}</b> em ${e?.em ? dataBR(e.em) : '—'}.${e?.obs ? `<br>${esc(e.obs)}` : ''}
      ${ed ? `<div><button type="button" class="btn btn-sec btn-sm" data-reabrir>Reabrir</button></div>` : ''}</div>`;
    return `<div class="tr-ef">
      <div class="tr-ef-box"><span>${JANELA_EF} dias antes</span><b class="tr-pl">${ef ? ef.antes : '—'}</b><small>chamados de ${esc((t.sistema || 'todos os sistemas').toLowerCase())} na ${esc(nomeMaqT(t.maquina) || 'máquina')}</small></div>
      <div class="tr-ef-box ${ef ? '' : 'tr-ef-vazio'}"><span>${JANELA_EF} dias depois</span><b>${ef ? ef.depois : '—'}</b><small>${ef ? (ef.faltam ? `contando: ${ef.passados} de ${JANELA_EF} dias (desde ${dataBR(ef.d0)})` : `${JANELA_EF} dias completos desde ${dataBR(ef.d0)}`) : 'começa a contar quando todas as ações estiverem feitas'}</small></div>
      <div class="tr-ef-box"><span>Quem verifica marca</span>
        ${e?.eficaz === false ? `<p class="tr-pl">Não funcionou (${e.em ? dataBR(e.em) : ''}, ${esc(e.por || '')}): ${esc(e.obs || 'nova ação necessária')}</p>` : ''}
        ${ed ? `<textarea class="campo" data-efobs rows="2" placeholder="Observação da verificação">${esc(e?.obs || '')}</textarea>
        <div class="tr-ef-bts"><button type="button" class="btn btn-ok" data-funcionou ${ef ? '' : 'disabled'}>✓ Funcionou: encerrar</button><button type="button" class="btn btn-ruim" data-naofuncionou ${ef ? '' : 'disabled'}>✕ Não funcionou: nova ação</button></div>
        ${ef && ef.faltam ? `<small class="muted">Ainda faltam ${ef.faltam} dias para completar os ${JANELA_EF}. Dá para encerrar antes, se tiver certeza.</small>` : ''}` : '<small class="muted">A gestão marca depois dos 90 dias.</small>'}</div>
    </div>`;
  };
  const desenhar = () => {
    const opMaq = [SEM_MAQUINA, FORNOS_GERAL, ...MAQUINAS.map((m) => m.codigo)];
    el.innerHTML = `<div class="pag tr-ficha">
      <p class="sub"><a href="#corretivas">Corretivas</a> › <a href="#tratativas">Tratativas</a> › <b>${esc(nomeMaqT(t.maquina) || 'Nova')}${t.sistema ? ' · ' + esc(t.sistema) : ''}</b></p>
      <div class="pag-topo pag-topo-acao"><div style="flex:1;min-width:0">
        <div class="tr-meta"><span data-chip>${chipStatus(t)}</span>
          <select class="campo campo-sm" data-campo="maquina" ${dis} aria-label="Máquina"><option value="">Máquina…</option>${opMaq.map((c) => `<option value="${c}" ${c === t.maquina ? 'selected' : ''}>${esc(nomeMaqT(c))}${porCodigo[c] ? ' · ' + esc(porCodigo[c].modelo) : ''}</option>`).join('')}</select>
          <select class="campo campo-sm" data-campo="sistema" ${dis} aria-label="Sistema"><option value="">Sistema…</option>${SIS.map((s) => `<option ${s === t.sistema ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
          <span class="muted">${t.aberta_em ? `aberta em ${dataBR(diaDe(t.aberta_em))}${t.aberta_por ? ` por ${esc(t.aberta_por)}` : ''}` : 'nova'}</span></div>
        <input class="campo tr-titulo" data-campo="titulo" value="${esc(t.titulo)}" placeholder="O problema, em uma linha (ex.: prensa da 13 perdendo pressão e travando)" ${dis} aria-label="Problema"></div>
        <div class="acoes-topo"><span class="tr-salvo" data-salvo>${ed ? (t.id ? 'Salvo ✓' : 'Ainda não salva') : 'Só leitura (a gestão edita)'}</span>
          <button type="button" class="btn btn-sec" data-pdf>${ic('baixar')} PDF para auditoria</button>
          ${gerente && t.id ? `<button type="button" class="icone" data-excluir title="Excluir tratativa" aria-label="Excluir tratativa">${ic('lixo')}</button>` : ''}</div></div>
      ${stepper()}
      <section class="bloco" data-sec="1"><h2>1 · O problema</h2><p class="sub">O que aconteceu e os chamados do SM que mostram isso</p>
        <div class="tr-2"><label class="tr-lbl">O que aconteceu<textarea class="campo" rows="4" data-campo="descricao" ${dis} placeholder="Ex.: em novembro a prensa travou 13 vezes, 6 com parada de linha…">${esc(t.descricao || '')}</textarea></label>
          <div class="tr-graf-box"><span class="tr-lbl">Chamados de ${esc((t.sistema || 'todos os sistemas').toLowerCase())} na ${esc(nomeMaqT(t.maquina) || 'máquina')} por mês</span>${grafico()}</div></div>
        <div data-chamados>${secChamados()}</div></section>
      <section class="bloco" data-sec="2"><h2>2 · Por que aconteceu</h2><p class="sub">Os 5 porquês ajudam a chegar na causa de verdade e não na medida paliativa (pode pular e escrever só a causa)</p>
        <div class="tr-pq">${t.porques.map((q, i) => `<b>${i + 1}</b><input class="campo" data-pq="${i}:p" value="${esc(q.p || '')}" placeholder="${i ? 'Por que…?' : 'Ex.: a prensa trava. Por quê?'}" ${dis}><input class="campo" data-pq="${i}:r" value="${esc(q.r || '')}" placeholder="Porque…" ${dis}>`).join('')}</div>
        <label class="tr-lbl">Causa raiz<textarea class="campo tr-causa" rows="2" data-campo="causa" ${dis} placeholder="Ex.: vedação interna da válvula direcional gasta: o óleo passa por dentro e a prensa perde pressão.">${esc(t.causa || '')}</textarea></label></section>
      <section class="bloco" data-sec="3"><h2>3 · O que foi feito</h2><p class="sub">Ações, quem faz, até quando e o número da compra ou da OM. Marque quando estiver feita.</p>
        <div data-acoes>${secAcoes()}</div>
        <h3 class="tr-h3">Evidências</h3><div data-fotos>${secFotos()}</div></section>
      <section class="bloco" data-sec="4"><h2>4 · Funcionou?</h2><p class="sub">O sistema conta sozinho os chamados de ${esc((t.sistema || 'todos os sistemas').toLowerCase())} na ${esc(nomeMaqT(t.maquina) || 'máquina')} ${JANELA_EF} dias antes e ${JANELA_EF} dias depois da última ação feita</p>
        <div data-ef>${secEficacia()}</div></section>
      <section class="bloco" data-sec="5"><h2>5 · O que muda daqui pra frente</h2><p class="sub">A lição aprendida: o que vira regra para não voltar a acontecer, aqui e nas outras máquinas (item na preventiva, peça no estoque…)</p>
        <textarea class="campo" rows="4" data-campo="licao" ${dis} placeholder="Ex.: item novo na preventiva: teste de pressão da prensa. Válvula reserva no estoque de peças críticas.">${esc(t.licao || '')}</textarea></section>
    </div>`;
    carregarMiniaturas(el);
  };
  const redesenhar = (sel, fn) => { const box = el.querySelector(sel); if (box) { box.innerHTML = fn(); carregarMiniaturas(box); } };
  desenhar();

  el.addEventListener('input', (e) => {
    const x = e.target; if (!ed) return;
    if (x.dataset.campo && x.tagName !== 'SELECT') { t[x.dataset.campo] = x.value; agendar(); }
    else if (x.dataset.pq) { const [i, k] = x.dataset.pq.split(':'); t.porques[+i][k] = x.value; agendar(); }
    else if (x.dataset.ac) { const [i, k] = x.dataset.ac.split(':'); t.acoes[+i][k] = x.value; agendar(); }
    else if (x.dataset.leg) { t.fotos[+x.dataset.leg].leg = x.value; agendar(); }
    else if (x.hasAttribute('data-efobs')) { t._obs = x.value; }
  });
  el.addEventListener('change', async (e) => {
    const x = e.target; if (!ed) return;
    if (x.tagName === 'SELECT' && x.dataset.campo) {
      t[x.dataset.campo] = x.value;
      // mudou máquina ou sistema: liga os chamados dos últimos 120 dias desse par (se ainda não tinha nenhum)
      if (!(t.chamados || []).length) t.chamados = base().filter((c) => diaDe(c.abertura) >= somaDias(hoje(), -120)).map((c) => c.os);
      desenhar(); salvar();
    } else if (x.dataset.ch) { const os = +x.dataset.ch; t.chamados = x.checked ? [...new Set([...(t.chamados || []), os])] : t.chamados.filter((o) => o !== os); redesenhar('[data-chamados]', secChamados); agendar(); }
    else if (x.dataset.feita) { const a = t.acoes[+x.dataset.feita]; a.status = x.checked ? 'feita' : 'aberta'; a.feita_em = x.checked ? hoje() : null; redesenhar('[data-acoes]', secAcoes); redesenhar('[data-ef]', secEficacia); salvar(); }
    else if (x.dataset.ac && x.type === 'date') { const [i, k] = x.dataset.ac.split(':'); t.acoes[+i][k] = x.value; redesenhar('[data-acoes]', secAcoes); agendar(); }
    else if (x.hasAttribute('data-trfoto')) {
      const lbl = x.closest('label'); lbl.classList.add('enviando');
      const p = await tirarFoto(x, `tratativa-${t.id || 'nova'}`); lbl.classList.remove('enviando');
      if (p) { t.fotos.push({ p, leg: '' }); redesenhar('[data-fotos]', secFotos); salvar(); el.querySelector(`[data-leg="${t.fotos.length - 1}"]`)?.focus(); }
    }
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button, a[data-ir]'); if (!b) return;
    if (b.dataset.ir) { e.preventDefault(); el.querySelector(`[data-sec="${b.dataset.ir}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (b.hasAttribute('data-vertodos')) { verTodos = !verTodos; redesenhar('[data-chamados]', secChamados); return; }
    if (b.hasAttribute('data-pdf')) { await salvar(); if (ed && !t.id) { toast('Escolha a máquina e escreva o problema antes.', 'erro'); return; } return gerarPdfTratativa(t, todas, b); }
    if (!ed) return;
    if (b.hasAttribute('data-addac')) { t.acoes.push({ o: '', quem: '', prazo: '', ref: '', status: 'aberta', feita_em: null }); redesenhar('[data-acoes]', secAcoes); el.querySelector(`[data-ac="${t.acoes.length - 1}:o"]`)?.focus(); }
    else if (b.dataset.rmac) { t.acoes.splice(+b.dataset.rmac, 1); redesenhar('[data-acoes]', secAcoes); redesenhar('[data-ef]', secEficacia); salvar(); }
    else if (b.dataset.rmfoto) { t.fotos = t.fotos.filter((f) => f.p !== b.dataset.rmfoto); redesenhar('[data-fotos]', secFotos); salvar(); }
    else if (b.hasAttribute('data-addom-ok')) {
      const inp = el.querySelector('[data-addom]'), os = +inp.value.replace(/\D/g, '');
      if (!os) return; if (!todas.some((c) => c.os === os)) { toast(`OM ${os} não está nas corretivas importadas.`, 'erro'); return; }
      t.chamados = [...new Set([...(t.chamados || []), os])]; redesenhar('[data-chamados]', secChamados); salvar();
    } else if (b.hasAttribute('data-funcionou') || b.hasAttribute('data-naofuncionou')) {
      const ok = b.hasAttribute('data-funcionou'), ef = eficaciaAuto(t, todas);
      t.eficacia = { eficaz: ok, obs: t._obs ?? t.eficacia?.obs ?? '', em: hoje(), por: quem, antes: ef?.antes ?? null, depois: ef?.depois ?? null, queda: ef?.queda ?? null, dias: ef?.passados ?? null };
      if (ok) { t.status = 'encerrada'; t.encerrada_em = new Date().toISOString(); toast('Tratativa encerrada: funcionou.'); }
      else { t.status = 'aberta'; t.encerrada_em = null; t.acoes.push({ o: '', quem: '', prazo: '', ref: '', status: 'aberta', feita_em: null }); toast('Registrado que não funcionou. Revise a causa e coloque a nova ação.'); }
      delete t._obs; desenhar(); await salvar();
      if (!ok) el.querySelector('[data-sec="2"]')?.scrollIntoView({ behavior: 'smooth' });
    } else if (b.hasAttribute('data-reabrir')) { t.status = 'aberta'; t.encerrada_em = null; t.eficacia = null; desenhar(); salvar(); }
    else if (b.hasAttribute('data-excluir')) {
      abrirModal({ titulo: 'Excluir tratativa', html: `<p>Excluir a tratativa <b>${esc(t.titulo)}</b>? As ações e a análise somem e não dá para desfazer.</p><div class="f-btns"><button type="button" class="btn btn-sec" data-fechar>Cancelar</button><button type="button" class="btn btn-perigo" data-sim>Excluir</button></div>`,
        onAbrir: (c, fechar) => { c.querySelector('[data-sim]').onclick = async () => { try { await excluirTratativa(t.id); fechar(); toast('Tratativa excluída.'); location.hash = '#tratativas'; } catch (er) { toast('Não foi possível excluir: ' + (er?.message || er), 'erro'); } }; } });
    }
  });
}

// ---------- PDF A4 para auditoria ----------
async function gerarPdfTratativa(t, todas, bt) {
  const txt = bt.innerHTML; bt.disabled = true; bt.textContent = 'Gerando PDF…';
  try {
    const urls = {}; await Promise.all((t.fotos || []).slice(0, 8).map((f) => urlFoto(f.p).then((u) => { urls[f.p] = u; }).catch(() => {})));
    const blob = await pdfDeHtml(folhaTratativa(t, todas, urls), { title: `Tratativa · ${nomeMaqT(t.maquina)} · ${t.titulo}` });
    await salvarArquivo(`Tratativa ${t.maquina} ${t.sistema || ''} ${diaDe(t.aberta_em)}.pdf`.replace(/\s+/g, ' ').replace(/[\\/:*?"<>|]/g, '-'), blob); toast('PDF gerado.');
  } catch (e) { toast('Não foi possível gerar o PDF: ' + (e?.message || e), 'erro'); }
  finally { bt.disabled = false; bt.innerHTML = txt; }
}
export function folhaTratativa(t, todas, urls = {}) {
  const lig = todas.filter((c) => (t.chamados || []).includes(c.os)).sort((a, b) => String(a.abertura).localeCompare(String(b.abertura)));
  const ac = acoesValidas(t), feitas = ac.filter((a) => a.status === 'feita').length, ef = eficaciaAuto(t, todas), s = statusDe(t), e = t.eficacia;
  const pq = (t.porques || []).filter((q) => q.p?.trim() || q.r?.trim());
  const tab = (cab, linhas) => `<table class="tf-tab"><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${linhas}</tbody></table>`;
  return `<div class="a4 tf">
    <div class="tf-cab"><img src="logo-vetore.png" alt=""><div><small>MANUTENÇÃO INJEÇÃO · TRATATIVA DE PROBLEMA RECORRENTE</small><h1>${esc(nomeMaqT(t.maquina))}${t.sistema ? ' · ' + esc(t.sistema) : ''}</h1><p>${esc(t.titulo)}</p></div>
      <div class="tf-dir">Aberta em ${t.aberta_em ? dataBR(diaDe(t.aberta_em)) : '—'}${t.aberta_por ? `<br>por ${esc(t.aberta_por)}` : ''}<br><b style="color:${ST_TRAT[s].cor === '#4cc38a' ? '#1f9d63' : ST_TRAT[s].cor}">${ST_TRAT[s].nome.toUpperCase()}</b></div></div>
    <div class="tf-corpo">
      <div class="tf-kpis">${[['CHAMADOS LIGADOS', lig.length, '#2f6fd6'], ['PARADA DE LINHA', lig.filter(ehPL).length, '#d9431f'], ['HORAS EM CHAMADO', hrs(lig.reduce((a, c) => a + horasParada(c), 0)), '#f0a93b'], ['AÇÕES FEITAS', `${feitas} de ${ac.length}`, '#1f9d63']].map(([r, v, c]) => `<div style="border-top-color:${c}"><small>${r}</small><b>${v}</b></div>`).join('')}</div>
      <div><h2>1. O problema</h2><p>${esc(t.descricao || '—')}</p><p class="tf-oms">OMs: ${lig.map((c) => c.os).join(', ') || '—'}</p></div>
      <div><h2>2. Por que aconteceu${pq.length ? ' (5 porquês)' : ''}</h2>${pq.length ? tab(['', 'Pergunta', 'Resposta'], pq.map((q, i) => `<tr><td>${i + 1}</td><td>${esc(q.p)}</td><td>${esc(q.r)}</td></tr>`).join('')) : ''}
        <div class="tf-causa"><b>Causa raiz:</b> ${esc(t.causa || '—')}</div></div>
      <div><h2>3. O que foi feito</h2>${tab(['Ação', 'Quem', 'Prazo', 'RC / pedido / OM', 'Situação'], ac.map((a) => `<tr><td>${esc(a.o)}</td><td>${esc(a.quem || '')}</td><td>${a.prazo ? dataBR(a.prazo).slice(0, 5) : ''}</td><td>${esc(a.ref || '')}</td><td style="color:${a.status === 'feita' ? '#1f9d63' : '#d9431f'};font-weight:700">${a.status === 'feita' ? `Feita ${a.feita_em ? dataBR(a.feita_em).slice(0, 5) : ''}` : 'Aberta'}</td></tr>`).join('') || '<tr><td colspan="5">Nenhuma ação.</td></tr>')}</div>
      ${(t.fotos || []).length ? `<div><h2>Evidências</h2><div class="tf-fotos">${t.fotos.slice(0, 8).map((f) => `<figure>${urls[f.p] ? `<img src="${urls[f.p]}" alt="">` : '<div class="fr-semfoto">foto</div>'}<figcaption>${esc(f.leg || '')}</figcaption></figure>`).join('')}</div></div>` : ''}
      <div class="tf-2"><div><h2>4. Funcionou? (eficácia, ${JANELA_EF} dias)</h2>
        ${s === 'encerrada' && e ? `<p>${JANELA_EF} dias antes: <b>${e.antes ?? '—'}</b> chamados · depois: <b>${e.depois ?? '—'}</b> (${txtEf(e)}).</p><p><b>Funcionou.</b> Verificado por ${esc(e.por || '—')} em ${e.em ? dataBR(e.em) : '—'}.${e.obs ? ' ' + esc(e.obs) : ''}</p>`
          : ef ? `<p>${JANELA_EF} dias antes: <b>${ef.antes}</b> chamados · depois (até agora, ${ef.passados} dias): <b>${ef.depois}</b>.</p><p class="tf-ass">Verificado por: ____________________ em ___/___/______</p>`
          : `<p>Começa a contar quando todas as ações estiverem feitas.</p><p class="tf-ass">Verificado por: ____________________ em ___/___/______</p>`}
        ${e?.eficaz === false && s !== 'encerrada' ? `<p style="color:#d9431f">Verificação anterior (${e.em ? dataBR(e.em) : ''}): não funcionou. ${esc(e.obs || '')}</p>` : ''}</div>
        <div><h2>5. O que muda daqui pra frente</h2><p>${esc(t.licao || '—').replace(/\n/g, '<br>')}</p></div></div>
    </div>
    <div class="tf-pe"><span>Gestão de Preventivas · Vetore · gerado em ${dataBR(hoje())}</span><span>Página 1 de 1</span></div>
  </div>`;
}

// ---------- para o balanço do mês ----------
export async function tratativasDoMes(k) {
  const lista = await tratativas().catch(() => []), todas = await corretivas().catch(() => []);
  const fim = (() => { let a = +k.slice(0, 4), m = +k.slice(5) + 1; if (m > 12) { m = 1; a++; } return `${a}-${String(m).padStart(2, '0')}-01`; })();
  const doMes = lista.filter((t) => diaDe(t.aberta_em) < fim && (statusDe(t) !== 'encerrada' || diaDe(t.encerrada_em) >= `${k}-01`));
  return doMes.map((t) => {
    const ac = acoesValidas(t), s = statusDe(t), ef = eficaciaAuto(t, todas);
    return { t, s, nome: ST_TRAT[s].nome, maquina: nomeMaqT(t.maquina), titulo: t.titulo, causa: t.causa || '', feito: ac.filter((a) => a.status === 'feita').map((a) => `${a.o}${a.ref ? ` (${a.ref})` : ''}`).join('; ') || (ac.length ? `planejado: ${ac[0].o}` : '—'),
      acoes: `${ac.filter((a) => a.status === 'feita').length}/${ac.length}`, nAcoes: ac.length, nFeitas: ac.filter((a) => a.status === 'feita').length,
      resultado: s === 'encerrada' && t.eficacia?.antes != null ? txtEf(t.eficacia) : s === 'eficacia' && ef ? `${ef.antes} → ${ef.depois} até agora` : ST_TRAT[s].nome, queda: s === 'encerrada' ? t.eficacia?.queda : null };
  });
}
