// =====================================================================
// Balanço do mês: preventivas (o que foi feito, fotos antes e depois),
// corretivas (máquina, atendente e problema que mais apareceram) e plano
// de ação. Vira apresentação em tela cheia, PDF e PowerPoint editável.
// =====================================================================
import { itens, hoje } from './situacao.js';
import { registros, acoes, corretivas, urlFoto, paresFotos } from './store.js';
import { porCodigo, SETORES, MESES, formulario } from './dados.js';
import { fechado, horasParada, FORNOS_GERAL, SEM_MAQUINA } from './corretivas-regras.js';
import { pdfDeHtml, salvarArquivo, carregar } from './relatorio.js';
import { tratativasDoMes, JANELA_EF } from './tratativas.js';
import { esc, ic, toast, esqueleto, dataBR, abrirModal } from './ui.js';

const MES_C = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const nomeMes = (k) => `${MESES[+k.slice(5) - 1]} de ${k.slice(0, 4)}`;
const Mes = (k) => { const t = nomeMes(k); return t[0].toUpperCase() + t.slice(1); };
const mesAnt = (k) => { let a = +k.slice(0, 4), m = +k.slice(5) - 1; if (!m) { m = 12; a--; } return `${a}-${String(m).padStart(2, '0')}`; };
const mesSeg = (k) => { let a = +k.slice(0, 4), m = +k.slice(5) + 1; if (m > 12) { m = 1; a++; } return `${a}-${String(m).padStart(2, '0')}`; };
const nomeMaq = (c) => (c === FORNOS_GERAL ? 'Fornos (geral)' : c === SEM_MAQUINA ? 'Sem máquina' : c);
const ehPL = (c) => /parada/i.test(c.prioridade || '');
const hrs = (h) => (h >= 48 ? `${(h / 24).toFixed(1).replace('.', ',')} dias` : `${h.toFixed(1).replace('.', ',')} h`);
const minTxt = (ms) => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };
const pct = (a, b) => (b ? Math.round(a / b * 100) : 0);
const dataCurta = (ts) => { const d = new Date(ts); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };
const contar = (l, f) => { const o = {}; l.forEach((x) => { const k = f(x); if (k) o[k] = (o[k] || 0) + 1; }); return Object.entries(o).sort((a, b) => b[1] - a[1]); };
const variacao = (a, b) => (!b ? null : Math.round((a - b) / b * 100));
// texto do assunto sem o código da máquina e sem pontuação, para achar os que se repetem
const normAssunto = (t) => (t || '').toLowerCase().replace(/vt[a-z]{2}\s*-?\s*\d+/g, '').replace(/\binj(etora)?\s*\d+\b/g, '').replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const STATUS_REG = { concluida: 'Concluída', ag_sup: 'Falta o supervisor', ag_ger: 'Falta o gerente' };

// ---------- números do mês ----------
export async function dadosBalanco(k) {
  const progs = itens().filter((i) => i.ciclo === k);
  const regs = registros().filter((r) => r.status !== 'rascunho' && r.ciclo === k).sort((a, b) => (a.fim || 0) - (b.fim || 0));
  const nok = (r) => Object.entries(r.respostas || {}).filter(([key, v]) => v.v === 'nok' && r.secoes.includes(key.split('.')[0]));
  const SEC = (r) => formulario(r.rev).secoes;
  const feitas = regs.map((r) => ({
    r, codigo: r.codigo, m: porCodigo[r.codigo], setor: porCodigo[r.codigo]?.setor, fim: r.fim, quem: r.manutentor?.nome || '—', dur: r.fim ? r.fim - r.inicio : 0,
    noks: nok(r).map(([key, v]) => `${SEC(r)[key.split('.')[0]].titulo.split(' · ')[0]} ${+key.split('.')[1] + 1}: ${v.obs || 'NOK'}`),
    status: STATUS_REG[r.status] || r.status, pares: paresFotos(r).filter((p) => p.a || p.d),
  }));
  const feitasCod = new Set(regs.map((r) => r.codigo));
  const naoFeitas = progs.filter((i) => !i.reg && !feitasCod.has(i.codigo));
  const porSetor = Object.keys(SETORES).map((s) => { const p = progs.filter((i) => i.setor === s); return { s, nome: SETORES[s].curto, prog: p.length, feitas: p.filter((i) => i.reg || feitasCod.has(i.codigo)).length }; }).filter((x) => x.prog);
  const proximas = itens().filter((i) => i.ciclo === mesSeg(k)).sort((a, b) => a.data.localeCompare(b.data));
  // ações do plano
  const ac = acoes();
  const acGeradas = ac.filter((a) => a.ciclo === k || (a.criada_em || '').startsWith(k));
  const acFechadas = ac.filter((a) => a.status === 'fechada' && (a.fechada_em || '').startsWith(k));
  const fimMes = `${mesSeg(k)}-01`;
  const acVencidas = ac.filter((a) => a.status !== 'fechada' && a.prazo && a.prazo < (hoje() < fimMes ? hoje() : fimMes));
  // corretivas
  const todas = await corretivas().catch(() => []);
  const doMes = (x) => todas.filter((c) => (c.abertura || '').slice(0, 7) === x);
  const A = doMes(k), B = doMes(mesAnt(k));
  const mttr = (l) => { const f = l.filter(fechado); return f.length ? f.reduce((s, c) => s + horasParada(c), 0) / f.length : 0; };
  const maqs = contar(A, (c) => c.maquina).map(([cod, n]) => {
    const l = A.filter((c) => c.maquina === cod);
    return { cod, nome: nomeMaq(cod), n, pl: l.filter(ehPL).length, horas: l.reduce((s, c) => s + horasParada(c), 0), antes: B.filter((c) => c.maquina === cod).length, sistema: contar(l, (c) => c.sistema)[0] || null };
  });
  const atend = contar(A, (c) => c.atendente).map(([nome, n]) => {
    const l = A.filter((c) => c.atendente === nome);
    return { nome, n, mttr: mttr(l), maqs: contar(l, (c) => nomeMaq(c.maquina)).slice(0, 3) };
  });
  const sistemas = contar(A, (c) => c.sistema || 'Outros / máquina').map(([nome, n]) => ({ nome, n, pl: A.filter((c) => (c.sistema || 'Outros / máquina') === nome && ehPL(c)).length }));
  const assuntos = contar(A, (c) => normAssunto(c.assunto)).filter(([t, n]) => t && n > 1).slice(0, 6)
    .map(([t, n]) => ({ t: A.find((c) => normAssunto(c.assunto) === t).assunto, n, maqs: [...new Set(A.filter((c) => normAssunto(c.assunto) === t).map((c) => nomeMaq(c.maquina)))].slice(0, 3) }));
  // 6 meses de chamados (para o mini-gráfico)
  const seis = []; let x = k; for (let i = 0; i < 6; i++) { seis.unshift(x); x = mesAnt(x); }
  const trats = await tratativasDoMes(k);
  return {
    k, progs, feitas, naoFeitas, porSetor, proximas, trats,
    tempoMedio: feitas.length ? feitas.reduce((s, f) => s + f.dur, 0) / feitas.length : 0,
    totalNok: feitas.reduce((s, f) => s + f.noks.length, 0),
    acGeradas, acFechadas, acVencidas,
    corr: { A, B, total: A.length, antes: B.length, pl: A.filter(ehPL).length, plAntes: B.filter(ehPL).length, mttr: mttr(A), mttrAntes: mttr(B), abertos: A.filter((c) => !fechado(c)).length, maqs, atend, sistemas, assuntos,
      seis: seis.map((m) => ({ k: m, n: doMes(m).length, pl: doMes(m).filter(ehPL).length })) },
  };
}

// arranjo das fotos no balanço (escolhido pelo gestor, guardado neste aparelho): { registro: [índices na ordem] }
const chaveArr = (k) => `prev-balanco-fotos-${k}`;
const lerArranjo = (k) => { try { return JSON.parse(localStorage.getItem(chaveArr(k)) || '{}'); } catch (e) { return {}; } };
const gravarArranjo = (k, a) => { try { localStorage.setItem(chaveArr(k), JSON.stringify(a)); } catch (e) { /* ok */ } };
export const paresNoBalanco = (f, arr = {}) => (arr[f.r.id] ? arr[f.r.id].map((i) => f.pares[i]).filter(Boolean) : f.pares);
// fotos antes/depois: url de cada foto
async function carregarFotos(d) {
  const out = {};
  await Promise.all(d.feitas.flatMap((f) => f.pares.flatMap((p) => [p.a, p.d])).filter(Boolean).map((p) => urlFoto(p).then((u) => { out[p] = u; }).catch(() => {})));
  return out;
}

// ---------- slides (HTML 1280 × 720) ----------
const chip = (v, menorMelhor = true, rot = '') => { if (v == null) return ''; const igual = Math.abs(v) < 2, bom = (v < 0) === menorMelhor;
  return `<span class="bl-var ${igual ? 'igual' : bom ? 'bom' : 'ruim'}">${igual ? '=' : v < 0 ? '▼' : '▲'} ${Math.abs(v)}%${rot ? ' ' + rot : ''}</span>`; };
const topo = (eyebrow, titulo, k) => `<div class="bl-topo"><div><span>${eyebrow}</span><h2>${titulo}</h2></div><div class="bl-marca"><img src="logo-vetore.png" alt=""><small>${Mes(k)}</small></div></div>`;
const pe = (n, tot) => `<div class="bl-pe"><span>Manutenção Injeção · Balanço do mês</span><span>${n} / ${tot}</span></div>`;
const barrasH = (l, { max = Math.max(1, ...l.map((x) => x.n)), cor = '#2f6fd6', extra = () => '' } = {}) => `<div class="bl-barras">${l.map((x) => `<div class="bl-barra"><span class="bl-barra-n">${esc(x.nome)}</span>
  <i><b style="width:${x.n / max * 100}%;background:${cor}">${x.pl != null && x.pl ? `<em style="width:${x.pl / x.n * 100}%"></em>` : ''}</b></i><strong>${x.n}</strong>${extra(x)}</div>`).join('')}</div>`;

export function slidesHtml(d, fotos = {}, arranjo = {}) {
  const S = [], c = d.corr, ant = MES_C[+mesAnt(d.k).slice(5) - 1];
  const feitasN = d.feitas.length, progN = d.progs.length, cump = pct(d.progs.filter((i) => i.reg || d.feitas.some((f) => f.codigo === i.codigo)).length, progN);
  // 1. capa
  S.push(`<div class="slide bl-capa"><img class="bl-capa-logo" src="logo-vetore.png" alt="Vetore"><div class="bl-capa-t"><span>MANUTENÇÃO INJEÇÃO · BALANÇO DO MÊS</span><h1>${Mes(d.k)}</h1><p>Preventivas, corretivas e plano de ação</p></div>
    <div class="bl-capa-kpis">
      <div><b>${feitasN}<small>/${progN}</small></b><span>preventivas feitas</span></div>
      <div><b>${c.total}</b><span>chamados corretivos ${chip(variacao(c.total, c.antes), true, 'vs ' + ant)}</span></div>
      <div><b>${c.pl}</b><span>parada de linha ${chip(variacao(c.pl, c.plAntes), true, 'vs ' + ant)}</span></div>
      <div><b>${d.acFechadas.length}</b><span>ações do plano fechadas</span></div>
    </div><i class="bl-faixa"></i></div>`);
  // 2. preventivas: resultado
  S.push(`<div class="slide">${topo('PREVENTIVAS', 'Resultado do mês', d.k)}<div class="bl-corpo bl-2">
    <div><div class="bl-hero"><b style="color:${cump >= 90 ? '#1f9d63' : cump >= 70 ? '#c98a12' : '#d9431f'}">${progN ? cump + '%' : '–'}</b><span>${progN ? `cumprimento do cronograma<br><small>${feitasN} feitas de ${progN} programadas</small>` : 'nenhuma preventiva programada neste mês'}</span></div>
      ${d.porSetor.map((x) => `<div class="bl-setor"><span>${x.nome}</span><i><b style="width:${pct(x.feitas, x.prog)}%"></b></i><strong>${x.feitas}/${x.prog}</strong></div>`).join('')}
      <div class="bl-mini-kpis"><div><b>${d.totalNok}</b><span>itens NOK encontrados</span></div><div><b>${feitasN ? minTxt(d.tempoMedio) : '–'}</b><span>tempo médio por preventiva</span></div><div><b>${d.acGeradas.length}</b><span>ações abertas no plano</span></div></div></div>
    <div><h3>${d.naoFeitas.length ? 'Não foram feitas' : 'Programadas do mês'}</h3>
      ${d.naoFeitas.length ? `<ul class="bl-lista">${d.naoFeitas.map((i) => `<li><b>${esc(i.codigo)}</b><span>${esc(porCodigo[i.codigo]?.modelo || '')} · era ${dataBR(i.data)}</span></li>`).join('')}</ul>`
        : progN ? '<p class="bl-ok">Todas as preventivas programadas foram feitas.</p>' : '<p class="bl-vazio">O cronograma de preventivas começa em dezembro de 2026.</p>'}</div>
  </div></div>`);
  // 3. preventivas: máquinas feitas (12 por slide)
  for (let i = 0; i < Math.max(1, Math.ceil(feitasN / 10)); i++) {
    const g = d.feitas.slice(i * 10, i * 10 + 10);
    S.push(`<div class="slide">${topo('PREVENTIVAS', `Máquinas feitas${feitasN > 10 ? ` (${i + 1}/${Math.ceil(feitasN / 10)})` : ''}`, d.k)}<div class="bl-corpo">
      ${g.length ? `<table class="bl-tab"><thead><tr><th>Máquina</th><th>Data</th><th>Manutentor</th><th>Tempo</th><th>NOK</th><th>Situação</th></tr></thead><tbody>
        ${g.map((f) => `<tr><td><b>${esc(f.codigo)}</b><small>${esc(f.m?.modelo || '')}</small></td><td>${f.fim ? dataCurta(f.fim) : '–'}</td><td>${esc(f.quem)}</td><td>${minTxt(f.dur)}</td><td>${f.noks.length ? `<span class="bl-nok">${f.noks.length}</span>` : '<span class="bl-zero">0</span>'}</td><td>${esc(f.status)}</td></tr>`).join('')}</tbody></table>`
        : '<p class="bl-vazio">Nenhuma preventiva registrada neste mês.</p>'}</div></div>`);
  }
  // 4. antes e depois: um slide por máquina, até 3 partes por slide (na ordem escolhida)
  d.feitas.forEach((f) => {
    const ps = paresNoBalanco(f, arranjo), nS = Math.ceil(ps.length / 3);
    for (let i = 0; i < ps.length; i += 3) {
      const g = ps.slice(i, i + 3);
      S.push(`<div class="slide">${topo('PREVENTIVAS · ANTES E DEPOIS', `${esc(f.codigo)}${nS > 1 ? ` <small>(${i / 3 + 1}/${nS})</small>` : ''}`, d.k)}<div class="bl-corpo bl-ad2">
        <p class="bl-ad2-info">${esc(f.m?.modelo || '')} · ${f.fim ? dataBR(new Date(f.fim).toISOString().slice(0, 10)) : ''} · ${esc(f.quem)} · <span class="${f.noks.length ? 'bl-ad2-nok' : 'bl-ad2-ok'}">${f.noks.length ? `${f.noks.length} NOK: ${esc(f.noks.slice(0, 2).join(' · '))}${f.noks.length > 2 ? '…' : ''}` : 'nenhum item NOK'}</span></p>
        <div class="bl-ad2-grade" style="--n:${g.length}">${g.map((p) => `<div class="bl-ad2-par"><b>${esc(p.t || 'Máquina')}</b>
          ${[['a', 'ANTES'], ['d', 'DEPOIS']].map(([q, rot]) => `<figure class="bl-ad-${q === 'a' ? 'antes' : 'depois'}">${fotos[p[q]] ? `<img src="${fotos[p[q]]}" alt="">` : '<div class="bl-semfoto">sem foto</div>'}<figcaption>${rot}</figcaption></figure>`).join('')}</div>`).join('')}</div>
      </div></div>`);
    }
  });
  // 5. corretivas: resumo com os 3 destaques
  const m1 = c.maqs.find((x) => x.cod !== SEM_MAQUINA) || c.maqs[0], a1 = c.atend[0], s1 = c.sistemas[0];
  S.push(`<div class="slide">${topo('CORRETIVAS · PORTAL SM', 'Resumo do mês', d.k)}<div class="bl-corpo">
    <div class="bl-kpis">
      <div style="--c:#2f6fd6"><span>Chamados</span><b>${c.total}</b>${chip(variacao(c.total, c.antes), true, 'vs ' + ant)}</div>
      <div style="--c:#d9431f"><span>Parada de linha</span><b>${c.pl}</b>${chip(variacao(c.pl, c.plAntes), true, 'vs ' + ant)}</div>
      <div style="--c:#1f9d63"><span>Tempo médio até fechar</span><b>${hrs(c.mttr)}</b>${chip(variacao(c.mttr, c.mttrAntes), true, 'vs ' + ant)}</div>
      <div style="--c:#f0a93b"><span>Ainda sem fechamento</span><b>${c.abertos}</b><small>chamados abertos no mês</small></div>
    </div>
    ${c.total ? `<div class="bl-dest">
      <div><span>MÁQUINA COM MAIS CHAMADOS</span><b>${esc(m1?.nome || '–')}</b><p>${m1 ? `${m1.n} chamados · ${pct(m1.n, c.total)}% do total${m1.pl ? ` · ${m1.pl} parada de linha` : ''}${m1.sistema ? `<br>Mais: ${esc(m1.sistema[0])} (${m1.sistema[1]})` : ''}` : ''}</p></div>
      <div><span>QUEM MAIS ATENDEU</span><b>${esc(a1?.nome || '–')}</b><p>${a1 ? `${a1.n} chamados · ${pct(a1.n, c.total)}% do total<br>Tempo médio até fechar: ${hrs(a1.mttr)}` : ''}</p></div>
      <div><span>PROBLEMA MAIS RELATADO</span><b>${esc(s1?.nome || '–')}</b><p>${s1 ? `${s1.n} chamados · ${pct(s1.n, c.total)}% do total${c.assuntos[0] ? `<br>Assunto que mais se repetiu: “${esc(c.assuntos[0].t)}” (${c.assuntos[0].n}×)` : ''}` : ''}</p></div>
    </div>` : '<p class="bl-vazio">Nenhum chamado importado do SM neste mês. Importe em Corretivas → Importar do SM.</p>'}
  </div></div>`);
  // 6. máquinas e atendentes
  if (c.total) {
    S.push(`<div class="slide">${topo('CORRETIVAS · PORTAL SM', 'Máquinas com mais chamados e quem mais atendeu', d.k)}<div class="bl-corpo bl-2">
      <div><h3>Máquinas <small><i class="bl-lg" style="background:#2f6fd6"></i>chamados <i class="bl-lg" style="background:#d9431f"></i>parada de linha</small></h3>
        ${barrasH(c.maqs.slice(0, 9).map((x) => ({ nome: x.nome, n: x.n, pl: x.pl, antes: x.antes })), { extra: (x) => `<small class="bl-ant">${x.antes ? `${ant}: ${x.antes}` : ''}</small>` })}</div>
      <div><h3>Quem mais atendeu</h3>
        ${barrasH(c.atend.slice(0, 7).map((x) => ({ nome: x.nome, n: x.n, maqs: x.maqs })), { cor: '#1f9d63', extra: (x) => `<small class="bl-ant">${esc(x.maqs.map(([m, q]) => `${m} (${q})`).slice(0, 2).join(', '))}</small>` })}</div>
    </div></div>`);
    // 7. problemas
    S.push(`<div class="slide">${topo('CORRETIVAS · PORTAL SM', 'Problemas mais relatados', d.k)}<div class="bl-corpo bl-2">
      <div><h3>Por sistema <small>(pelo assunto) <i class="bl-lg" style="background:#c98a12"></i>chamados <i class="bl-lg" style="background:#d9431f"></i>parada de linha</small></h3>${barrasH(c.sistemas.slice(0, 9), { cor: '#c98a12' })}</div>
      <div><h3>Assuntos que mais se repetiram</h3>${c.assuntos.length ? `<ol class="bl-assuntos">${c.assuntos.map((x) => `<li><b>${x.n}×</b><span>${esc(x.t)}<small>${esc(x.maqs.join(', '))}</small></span></li>`).join('')}</ol>` : '<p class="bl-vazio">Nenhum assunto se repetiu.</p>'}
        <h3 class="bl-h3-esp">Chamados nos últimos 6 meses</h3><div class="bl-seis">${c.seis.map((x) => { const mx = Math.max(1, ...c.seis.map((y) => y.n)); return `<div><em>${x.n}</em><span style="height:${x.n / mx * 100}%"><i style="flex:${x.n - x.pl}"></i><i style="flex:${x.pl}" class="pl"></i></span><small ${x.k === d.k ? 'class="at"' : ''}>${MES_C[+x.k.slice(5) - 1]}</small></div>`; }).join('')}</div></div>
    </div></div>`);
  }
  // 7b. tratativas (problemas analisados pela gestão)
  if (d.trats.length) {
    const tr = d.trats, nA = tr.reduce((a, x) => a + x.nAcoes, 0), nF = tr.reduce((a, x) => a + x.nFeitas, 0), enc = tr.filter((x) => x.s === 'encerrada'), qs = enc.map((x) => x.queda).filter((q) => q != null);
    const corS = { aberta: '#d9431f', andamento: '#2f6fd6', eficacia: '#c98a12', encerrada: '#1f9d63' };
    for (let i = 0; i < tr.length; i += 5) {
      S.push(`<div class="slide">${topo('CORRETIVAS · TRATATIVAS', `Problemas tratados${tr.length > 5 ? ` (${i / 5 + 1}/${Math.ceil(tr.length / 5)})` : ''}`, d.k)}<div class="bl-corpo">
        <div class="bl-kpis">
          <div style="--c:#2f6fd6"><span>Tratativas</span><b>${tr.length}</b><small>abertas ou mexidas no mês</small></div>
          <div style="--c:#1f9d63"><span>Ações feitas</span><b>${nF} de ${nA}</b></div>
          <div style="--c:#c98a12"><span>Ver se funcionou</span><b>${tr.filter((x) => x.s === 'eficacia').length}</b><small>${JANELA_EF} dias depois da última ação</small></div>
          <div style="--c:#1f9d63"><span>Funcionaram</span><b>${enc.length}</b><small>${qs.length ? `média ${qs.reduce((a, b) => a + b, 0) / qs.length < 0 ? '▼' : '▲'} ${Math.abs(Math.round(qs.reduce((a, b) => a + b, 0) / qs.length))}% nos chamados` : ''}</small></div></div>
        <table class="bl-tab bl-trat"><thead><tr><th>Máquina</th><th>Problema e causa</th><th>O que foi feito</th><th>Ações</th><th>Resultado</th></tr></thead><tbody>
        ${tr.slice(i, i + 5).map((x) => `<tr><td><b>${esc(x.maquina)}</b></td><td><b>${esc(x.titulo)}</b><small>${x.causa ? 'Causa: ' + esc(x.causa) : 'causa ainda não definida'}</small></td><td>${esc(x.feito)}</td><td>${x.acoes}</td><td><b style="color:${corS[x.s]}">${esc(x.resultado)}</b></td></tr>`).join('')}</tbody></table>
      </div></div>`);
    }
  }
  // 8. plano de ação e próximo mês
  S.push(`<div class="slide">${topo('PLANO DE AÇÃO E PRÓXIMO MÊS', 'O que ficou e o que vem', d.k)}<div class="bl-corpo bl-2">
    <div><div class="bl-mini-kpis bl-mini-3"><div><b>${d.acGeradas.length}</b><span>ações abertas no mês</span></div><div><b>${d.acFechadas.length}</b><span>fechadas no mês</span></div><div><b style="color:${d.acVencidas.length ? '#d9431f' : '#1f9d63'}">${d.acVencidas.length}</b><span>vencidas</span></div></div>
      <h3>Ações vencidas</h3>${d.acVencidas.length ? `<ul class="bl-lista">${d.acVencidas.slice(0, 7).map((a) => `<li><b>${esc(a.codigo)}</b><span>${esc(a.acao || a.item || '')} · ${esc(a.responsavel || 'sem responsável')} · prazo ${dataBR(a.prazo)}</span></li>`).join('')}</ul>` : '<p class="bl-ok">Nenhuma ação vencida.</p>'}</div>
    <div><h3>Preventivas programadas para ${nomeMes(mesSeg(d.k))}</h3>${d.proximas.length ? `<ul class="bl-lista bl-prox">${d.proximas.slice(0, 12).map((i) => `<li><b>${dataCurta(i.data + 'T12:00:00')}</b><span>${esc(i.codigo)} · ${esc(porCodigo[i.codigo]?.modelo || '')} · ${SETORES[i.setor].curto}</span></li>`).join('')}${d.proximas.length > 12 ? `<li><span>e mais ${d.proximas.length - 12}</span></li>` : ''}</ul>` : '<p class="bl-vazio">Nada programado.</p>'}</div>
  </div></div>`);
  return S.map((s, i) => s.replace(/<\/div>$/, `${i ? pe(i + 1, S.length) : ''}</div>`));
}

// ---------- PowerPoint editável (mesmos números, gráficos nativos) ----------
async function dataUrl(u) { const b = await (await fetch(u)).blob(); return new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); }); }
export async function gerarPptx(d, fotos, arranjo = {}) {
  const P = await carregar('https://cdn.jsdelivr.net/npm/pptxgenjs@4.0.1/dist/pptxgen.bundle.js', 'PptxGenJS');
  const pp = new P(); pp.layout = 'LAYOUT_WIDE'; pp.author = 'Gestão de Preventivas · Vetore'; pp.title = `Balanço da manutenção · ${Mes(d.k)}`;
  const F = 'Arial', ESC = '121417', AM = 'FFC20E', CINZA = '5B6470', c = d.corr, ant = MES_C[+mesAnt(d.k).slice(5) - 1];
  const logo = await dataUrl('logo-vetore.png').catch(() => null);
  const varTxt = (v, rot) => (v == null ? '' : `${Math.abs(v) < 2 ? '=' : v < 0 ? '▼' : '▲'} ${Math.abs(v)}% vs ${rot}`);
  const varCor = (v) => (v == null || Math.abs(v) < 2 ? CINZA : v < 0 ? '1F9D63' : 'D9431F');
  let n = 0; const lista = [];
  const base = (eyebrow, titulo) => {
    const s = pp.addSlide(); n++;
    s.background = { color: 'FFFFFF' };
    s.addShape(pp.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 1.05, fill: { color: ESC } });
    s.addShape(pp.ShapeType.rect, { x: 0, y: 1.05, w: 13.333, h: 0.07, fill: { color: AM } });
    s.addText(eyebrow, { x: 0.5, y: 0.14, w: 9, h: 0.3, fontFace: F, fontSize: 11, bold: true, color: AM, charSpacing: 1 });
    s.addText(titulo, { x: 0.5, y: 0.42, w: 10, h: 0.5, fontFace: F, fontSize: 24, bold: true, color: 'FFFFFF' });
    if (logo) s.addImage({ data: logo, x: 11.2, y: 0.25, w: 1.6, h: 0.42 });
    s.addText(`${Mes(d.k)}`, { x: 10.2, y: 0.68, w: 2.6, h: 0.28, fontFace: F, fontSize: 10, color: 'AAB2BC', align: 'right' });
    s.addText(`Manutenção Injeção · Balanço do mês`, { x: 0.5, y: 7.08, w: 8, h: 0.3, fontFace: F, fontSize: 9, color: '8A929C' });
    lista.push(s); return s;
  };
  const kpi = (s, x, y, w, rot, val, sub, cor) => {
    s.addShape(pp.ShapeType.rect, { x, y, w, h: 1.35, fill: { color: 'FFFFFF' }, line: { color: 'DFE3E8', width: 1 } });
    s.addShape(pp.ShapeType.rect, { x, y, w, h: 0.07, fill: { color: cor } });
    s.addText(rot.toUpperCase(), { x: x + 0.15, y: y + 0.15, w: w - 0.3, h: 0.25, fontFace: F, fontSize: 9, bold: true, color: CINZA });
    s.addText(String(val), { x: x + 0.15, y: y + 0.4, w: w - 0.3, h: 0.55, fontFace: F, fontSize: 28, bold: true, color: '111111' });
    if (sub) s.addText(sub.t, { x: x + 0.15, y: y + 0.98, w: w - 0.3, h: 0.25, fontFace: F, fontSize: 9.5, bold: true, color: sub.c || CINZA });
  };
  const barras = (s, l, x, y, w, h, cor, nome) => {
    if (!l.length) return;
    const r = l.slice().reverse();
    s.addChart(pp.ChartType.bar, [{ name: nome, labels: r.map((v) => v.nome), values: r.map((v) => v.n) }], {
      x, y, w, h, barDir: 'bar', chartColors: [cor], showValue: true, dataLabelFontSize: 10, dataLabelColor: '333333', dataLabelPosition: 'outEnd',
      catAxisLabelFontSize: 10, catAxisLabelFontFace: F, valAxisHidden: true, valGridLine: { style: 'none' }, catGridLine: { style: 'none' }, barGapWidthPct: 45, showLegend: false,
    });
  };
  const titulo3 = (s, t, x, y, w) => s.addText(t, { x, y, w, h: 0.35, fontFace: F, fontSize: 14, bold: true, color: '111111' });
  const feitasN = d.feitas.length, progN = d.progs.length, cump = pct(d.progs.filter((i) => i.reg || d.feitas.some((f) => f.codigo === i.codigo)).length, progN);

  // capa
  { const s = pp.addSlide(); n++; lista.push(s); s.background = { color: ESC };
    if (logo) s.addImage({ data: logo, x: 0.7, y: 0.6, w: 2.3, h: 0.6 });
    s.addText('MANUTENÇÃO INJEÇÃO · BALANÇO DO MÊS', { x: 0.7, y: 2.0, w: 11, h: 0.4, fontFace: F, fontSize: 14, bold: true, color: AM, charSpacing: 2 });
    s.addText(Mes(d.k), { x: 0.7, y: 2.4, w: 11, h: 1.1, fontFace: F, fontSize: 54, bold: true, color: 'FFFFFF' });
    s.addText('Preventivas, corretivas e plano de ação', { x: 0.7, y: 3.5, w: 11, h: 0.45, fontFace: F, fontSize: 18, color: 'AAB2BC' });
    [[`${feitasN}/${progN}`, 'preventivas feitas', ''], [c.total, 'chamados corretivos', varTxt(variacao(c.total, c.antes), ant)], [c.pl, 'parada de linha', varTxt(variacao(c.pl, c.plAntes), ant)], [d.acFechadas.length, 'ações do plano fechadas', '']]
      .forEach(([v, r, sub], i) => { const x = 0.7 + i * 3.05;
        s.addShape(pp.ShapeType.rect, { x, y: 4.7, w: 2.8, h: 1.6, fill: { color: '1E2228' }, line: { color: '2E343C', width: 1 } });
        s.addText(String(v), { x: x + 0.2, y: 4.85, w: 2.4, h: 0.7, fontFace: F, fontSize: 36, bold: true, color: 'FFFFFF' });
        s.addText(r, { x: x + 0.2, y: 5.55, w: 2.4, h: 0.3, fontFace: F, fontSize: 12, color: 'AAB2BC' });
        if (sub) s.addText(sub, { x: x + 0.2, y: 5.85, w: 2.4, h: 0.3, fontFace: F, fontSize: 10, bold: true, color: varCor(i === 1 ? variacao(c.total, c.antes) : variacao(c.pl, c.plAntes)) }); });
    s.addShape(pp.ShapeType.rect, { x: 0, y: 7.38, w: 13.333, h: 0.12, fill: { color: AM } }); }

  // preventivas: resultado
  { const s = base('PREVENTIVAS', 'Resultado do mês');
    s.addText(progN ? `${cump}%` : '–', { x: 0.5, y: 1.45, w: 2.6, h: 1.1, fontFace: F, fontSize: 60, bold: true, color: cump >= 90 ? '1F9D63' : cump >= 70 ? 'C98A12' : 'D9431F' });
    s.addText(progN ? [{ text: 'cumprimento do cronograma\n', options: { fontSize: 16, color: '111111' } }, { text: `${feitasN} feitas de ${progN} programadas`, options: { fontSize: 12, color: CINZA } }] : 'nenhuma preventiva programada neste mês', { x: 3.1, y: 1.55, w: 3.5, h: 0.9, fontFace: F });
    if (d.porSetor.length) s.addChart(pp.ChartType.bar, [{ name: 'Feitas', labels: d.porSetor.map((x) => x.nome), values: d.porSetor.map((x) => x.feitas) }, { name: 'Programadas', labels: d.porSetor.map((x) => x.nome), values: d.porSetor.map((x) => x.prog) }],
      { x: 0.5, y: 2.7, w: 6, h: 2.4, barDir: 'bar', chartColors: ['1F9D63', 'C9CED5'], showValue: true, dataLabelFontSize: 10, showLegend: true, legendPos: 'b', legendFontSize: 10, valAxisHidden: true, valGridLine: { style: 'none' }, catAxisLabelFontSize: 11 });
    [[d.totalNok, 'itens NOK encontrados'], [feitasN ? minTxt(d.tempoMedio) : '–', 'tempo médio por preventiva'], [d.acGeradas.length, 'ações abertas no plano']].forEach(([v, r], i) => kpi(s, 0.5 + i * 2.05, 5.4, 1.9, r, v, null, ['D9431F', '2F6FD6', 'F0A93B'][i]));
    titulo3(s, d.naoFeitas.length ? 'Não foram feitas' : 'Programadas do mês', 7.2, 1.45, 5.6);
    s.addText(d.naoFeitas.length ? d.naoFeitas.map((i) => ({ text: `${i.codigo} · ${porCodigo[i.codigo]?.modelo || ''} · era ${dataBR(i.data)}`, options: { bullet: true, breakLine: true } }))
      : progN ? 'Todas as preventivas programadas foram feitas.' : 'O cronograma de preventivas começa em dezembro de 2026.', { x: 7.2, y: 1.9, w: 5.6, h: 4.6, fontFace: F, fontSize: 13, color: '333333', valign: 'top' }); }

  // máquinas feitas
  for (let i = 0; i < Math.max(1, Math.ceil(feitasN / 10)); i++) {
    const s = base('PREVENTIVAS', `Máquinas feitas${feitasN > 10 ? ` (${i + 1}/${Math.ceil(feitasN / 10)})` : ''}`);
    const g = d.feitas.slice(i * 10, i * 10 + 10);
    if (!g.length) { s.addText('Nenhuma preventiva registrada neste mês.', { x: 0.5, y: 2, w: 12, h: 0.5, fontFace: F, fontSize: 16, color: CINZA }); continue; }
    const cab = ['Máquina', 'Modelo', 'Data', 'Manutentor', 'Tempo', 'NOK', 'Situação'].map((t) => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: '2B3138' } } }));
    s.addTable([cab, ...g.map((f) => [f.codigo, f.m?.modelo || '', f.fim ? dataCurta(f.fim) : '–', f.quem, minTxt(f.dur), { text: String(f.noks.length), options: { color: f.noks.length ? 'D9431F' : '1F9D63', bold: true } }, f.status])],
      { x: 0.5, y: 1.45, w: 12.3, colW: [1.4, 2.2, 1.0, 3.0, 1.2, 0.8, 2.7], fontFace: F, fontSize: 12, border: { type: 'solid', color: 'E3E6EA', pt: 1 }, rowH: 0.38, autoPage: false });
  }
  // antes e depois: um slide por máquina, até 3 partes por slide
  for (const f of d.feitas) {
    const ps = paresNoBalanco(f, arranjo), nS = Math.ceil(ps.length / 3);
    for (let i = 0; i < ps.length; i += 3) {
      const g = ps.slice(i, i + 3), s = base('PREVENTIVAS · ANTES E DEPOIS', `${f.codigo}${nS > 1 ? ` (${i / 3 + 1}/${nS})` : ''}`);
      s.addText([{ text: `${f.m?.modelo || ''} · ${f.fim ? dataCurta(f.fim) : ''} · ${f.quem} · `, options: { color: CINZA } }, { text: f.noks.length ? `${f.noks.length} NOK: ${f.noks.slice(0, 2).join(' · ')}` : 'nenhum item NOK', options: { color: f.noks.length ? 'B5361A' : '1F9D63', bold: true } }],
        { x: 0.5, y: 1.25, w: 12.3, h: 0.35, fontFace: F, fontSize: 12 });
      const W = 12.33 / g.length;
      for (const [j, p] of g.entries()) {
        const x = 0.5 + j * W, w = W - 0.25;
        s.addText(p.t || 'Máquina', { x, y: 1.62, w, h: 0.34, fontFace: F, fontSize: 14, bold: true, color: '111111' });
        for (const [q, rot, k] of [['a', 'ANTES', 0], ['d', 'DEPOIS', 1]]) {
          // uma parte só: antes e depois lado a lado; mais partes: antes em cima, depois embaixo
          const so = g.length === 1, fx = so ? x + k * (w / 2 + 0.08) : x, fw = so ? w / 2 - 0.08 : w, y = so ? 2.0 : 2.0 + k * 2.5, fh = so ? 4.9 : 2.4, u = fotos[p[q]];
          if (u) s.addImage({ data: await dataUrl(u), x: fx, y, w: fw, h: fh, sizing: { type: 'cover', w: fw, h: fh } });
          else s.addShape(pp.ShapeType.rect, { x: fx, y, w: fw, h: fh, fill: { color: 'EEF0F3' } });
          s.addText(rot, { x: fx + 0.08, y: y + 0.08, w: 1.0, h: 0.28, fontFace: F, fontSize: 9, bold: true, color: k ? 'FFFFFF' : '111111', fill: { color: k ? '1F9D63' : 'F0A93B' }, align: 'center' });
        }
      }
    }
  }
  // corretivas: resumo
  { const s = base('CORRETIVAS · PORTAL SM', 'Resumo do mês');
    kpi(s, 0.5, 1.4, 2.9, 'Chamados', c.total, { t: varTxt(variacao(c.total, c.antes), ant), c: varCor(variacao(c.total, c.antes)) }, '2F6FD6');
    kpi(s, 3.6, 1.4, 2.9, 'Parada de linha', c.pl, { t: varTxt(variacao(c.pl, c.plAntes), ant), c: varCor(variacao(c.pl, c.plAntes)) }, 'D9431F');
    kpi(s, 6.7, 1.4, 2.9, 'Tempo médio até fechar', hrs(c.mttr), { t: varTxt(variacao(c.mttr, c.mttrAntes), ant), c: varCor(variacao(c.mttr, c.mttrAntes)) }, '1F9D63');
    kpi(s, 9.8, 1.4, 3.0, 'Ainda sem fechamento', c.abertos, { t: 'chamados abertos no mês' }, 'F0A93B');
    const m1 = c.maqs.find((x) => x.cod !== SEM_MAQUINA) || c.maqs[0], a1 = c.atend[0], s1 = c.sistemas[0];
    const cards = [
      ['MÁQUINA COM MAIS CHAMADOS', m1?.nome || '–', m1 ? `${m1.n} chamados · ${pct(m1.n, c.total)}% do total${m1.pl ? ` · ${m1.pl} parada de linha` : ''}${m1.sistema ? `\nMais: ${m1.sistema[0]} (${m1.sistema[1]})` : ''}` : ''],
      ['QUEM MAIS ATENDEU', a1?.nome || '–', a1 ? `${a1.n} chamados · ${pct(a1.n, c.total)}% do total\nTempo médio até fechar: ${hrs(a1.mttr)}` : ''],
      ['PROBLEMA MAIS RELATADO', s1?.nome || '–', s1 ? `${s1.n} chamados · ${pct(s1.n, c.total)}% do total${c.assuntos[0] ? `\nMais repetido: “${c.assuntos[0].t}” (${c.assuntos[0].n}×)` : ''}` : ''],
    ];
    cards.forEach(([r, t, sub], i) => { const x = 0.5 + i * 4.15;
      s.addShape(pp.ShapeType.rect, { x, y: 3.1, w: 3.95, h: 3.6, fill: { color: 'F6F7F9' }, line: { color: 'E3E6EA', width: 1 } });
      s.addShape(pp.ShapeType.rect, { x, y: 3.1, w: 0.08, h: 3.6, fill: { color: AM } });
      s.addText(r, { x: x + 0.3, y: 3.3, w: 3.5, h: 0.3, fontFace: F, fontSize: 10, bold: true, color: CINZA, charSpacing: 1 });
      s.addText(t, { x: x + 0.3, y: 3.65, w: 3.5, h: 1.0, fontFace: F, fontSize: 24, bold: true, color: '111111', valign: 'top', fit: 'shrink' });
      s.addText(sub, { x: x + 0.3, y: 4.75, w: 3.5, h: 1.8, fontFace: F, fontSize: 12, color: '333333', valign: 'top' }); }); }
  if (c.total) {
    { const s = base('CORRETIVAS · PORTAL SM', 'Máquinas com mais chamados e quem mais atendeu');
      titulo3(s, 'Máquinas', 0.5, 1.35, 6); barras(s, c.maqs.slice(0, 9).map((x) => ({ nome: x.nome, n: x.n })), 0.5, 1.75, 6.0, 5.2, '2F6FD6', 'Chamados');
      titulo3(s, 'Quem mais atendeu', 6.9, 1.35, 6); barras(s, c.atend.slice(0, 8).map((x) => ({ nome: x.nome, n: x.n })), 6.9, 1.75, 6.0, 5.2, '1F9D63', 'Chamados atendidos'); }
    { const s = base('CORRETIVAS · PORTAL SM', 'Problemas mais relatados');
      titulo3(s, 'Por sistema (pelo assunto do chamado)', 0.5, 1.35, 6); barras(s, c.sistemas.slice(0, 9), 0.5, 1.75, 6.0, 5.2, 'C98A12', 'Chamados');
      titulo3(s, 'Assuntos que mais se repetiram', 6.9, 1.35, 6);
      s.addText(c.assuntos.length ? c.assuntos.map((x) => ({ text: `${x.n}×  ${x.t}  (${x.maqs.join(', ')})`, options: { bullet: { type: 'number' }, breakLine: true } })) : 'Nenhum assunto se repetiu.', { x: 6.9, y: 1.8, w: 6, h: 2.6, fontFace: F, fontSize: 12, color: '333333', valign: 'top' });
      titulo3(s, 'Chamados nos últimos 6 meses', 6.9, 4.45, 6);
      s.addChart(pp.ChartType.bar, [{ name: 'Outros', labels: c.seis.map((x) => MES_C[+x.k.slice(5) - 1]), values: c.seis.map((x) => x.n - x.pl) }, { name: 'Parada de linha', labels: c.seis.map((x) => MES_C[+x.k.slice(5) - 1]), values: c.seis.map((x) => x.pl) }],
        { x: 6.9, y: 4.8, w: 6, h: 2.1, barDir: 'col', barGrouping: 'stacked', chartColors: ['8AA0B8', 'D9431F'], showLegend: true, legendPos: 'r', legendFontSize: 9, valAxisHidden: true, valGridLine: { style: 'none' }, catAxisLabelFontSize: 10 }); }
  }
  // tratativas
  for (let i = 0; i < d.trats.length; i += 5) {
    const tr = d.trats, s = base('CORRETIVAS · TRATATIVAS', `Problemas tratados${tr.length > 5 ? ` (${i / 5 + 1}/${Math.ceil(tr.length / 5)})` : ''}`);
    const nA = tr.reduce((a, x) => a + x.nAcoes, 0), nF = tr.reduce((a, x) => a + x.nFeitas, 0), enc = tr.filter((x) => x.s === 'encerrada'), qs = enc.map((x) => x.queda).filter((q) => q != null);
    kpi(s, 0.5, 1.35, 2.9, 'Tratativas', tr.length, null, '2F6FD6'); kpi(s, 3.6, 1.35, 2.9, 'Ações feitas', `${nF} de ${nA}`, null, '1F9D63');
    kpi(s, 6.7, 1.35, 2.9, 'Ver se funcionou', tr.filter((x) => x.s === 'eficacia').length, null, 'C98A12');
    kpi(s, 9.8, 1.35, 3.0, 'Funcionaram', enc.length, qs.length ? { t: `média ${qs.reduce((a, b) => a + b, 0) / qs.length < 0 ? '▼' : '▲'} ${Math.abs(Math.round(qs.reduce((a, b) => a + b, 0) / qs.length))}%`, c: '1F9D63' } : null, '1F9D63');
    const corS = { aberta: 'D9431F', andamento: '2F6FD6', eficacia: 'C98A12', encerrada: '1F9D63' };
    const cab = ['Máquina', 'Problema e causa', 'O que foi feito', 'Ações', 'Resultado'].map((t) => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: '2B3138' } } }));
    s.addTable([cab, ...tr.slice(i, i + 5).map((x) => [{ text: x.maquina, options: { bold: true } }, { text: [{ text: x.titulo, options: { bold: true, breakLine: true } }, { text: x.causa ? 'Causa: ' + x.causa : 'causa ainda não definida', options: { color: CINZA, fontSize: 10 } }] }, x.feito, x.acoes, { text: x.resultado, options: { bold: true, color: corS[x.s] } }])],
      { x: 0.5, y: 2.95, w: 12.3, colW: [1.3, 4.0, 4.2, 0.8, 2.0], fontFace: F, fontSize: 11.5, border: { type: 'solid', color: 'E3E6EA', pt: 1 }, valign: 'top', autoPage: false });
  }
  // plano de ação e próximo mês
  { const s = base('PLANO DE AÇÃO E PRÓXIMO MÊS', 'O que ficou e o que vem');
    [[d.acGeradas.length, 'ações abertas no mês', 'F0A93B'], [d.acFechadas.length, 'fechadas no mês', '1F9D63'], [d.acVencidas.length, 'vencidas', 'D9431F']].forEach(([v, r, cor], i) => kpi(s, 0.5 + i * 2.05, 1.4, 1.9, r, v, null, cor));
    titulo3(s, 'Ações vencidas', 0.5, 3.0, 6);
    s.addText(d.acVencidas.length ? d.acVencidas.slice(0, 7).map((a) => ({ text: `${a.codigo} · ${a.acao || a.item || ''} · ${a.responsavel || 'sem responsável'} · prazo ${dataBR(a.prazo)}`, options: { bullet: true, breakLine: true } })) : 'Nenhuma ação vencida.', { x: 0.5, y: 3.4, w: 6, h: 3.4, fontFace: F, fontSize: 12, color: '333333', valign: 'top' });
    titulo3(s, `Preventivas programadas para ${nomeMes(mesSeg(d.k))}`, 6.9, 1.4, 6);
    s.addText(d.proximas.length ? d.proximas.slice(0, 14).map((i) => ({ text: `${dataCurta(i.data + 'T12:00:00')} · ${i.codigo} · ${porCodigo[i.codigo]?.modelo || ''} · ${SETORES[i.setor].curto}`, options: { bullet: true, breakLine: true } })) : 'Nada programado.', { x: 6.9, y: 1.8, w: 6, h: 5.0, fontFace: F, fontSize: 12, color: '333333', valign: 'top' }); }
  // número das páginas
  lista.forEach((s, i) => { if (i) s.addText(`${i + 1} / ${n}`, { x: 11.3, y: 7.08, w: 1.5, h: 0.3, fontFace: F, fontSize: 9, color: '8A929C', align: 'right' }); });
  return pp.write({ outputType: 'blob' });
}

// ---------- tela ----------
export async function telaBalanco(el) {
  el.innerHTML = esqueleto('Montando o balanço');
  const todas = await corretivas().catch(() => []);
  const h = hoje(), atual = h.slice(0, 7);
  const meses = [...new Set([...todas.map((c) => (c.abertura || '').slice(0, 7)), ...registros().filter((r) => r.status !== 'rascunho').map((r) => r.ciclo), ...itens().filter((i) => i.ciclo <= atual).map((i) => i.ciclo), atual])]
    .filter((k) => /^\d{4}-\d{2}$/.test(k) && k <= atual).sort().reverse();
  // fim do mês (a partir do dia 20): o mês atual; senão, o mês que acabou
  let k = sessionStorage.getItem('prev-balanco-mes') || (+h.slice(8) >= 20 ? atual : mesAnt(atual));
  if (!meses.includes(k)) k = meses[0];
  let d, fotos, slides, arranjo;
  const montar = async (recalcular = true) => {
    if (recalcular) { d = await dadosBalanco(k); fotos = await carregarFotos(d); }
    arranjo = lerArranjo(k); slides = slidesHtml(d, fotos, arranjo);
    el.innerHTML = `<div class="pag">
      <div class="pag-topo pag-topo-acao"><div><h1 class="tit">Balanço do mês</h1><p class="sub">Preventivas feitas com fotos antes e depois, corretivas do portal SM e plano de ação · ${slides.length} slides</p></div>
        <div class="acoes-topo">
          <select class="campo" data-mes aria-label="Mês do balanço">${meses.map((x) => `<option value="${x}" ${x === k ? 'selected' : ''}>${Mes(x)}${x === atual ? ' (em andamento)' : ''}</option>`).join('')}</select>
          ${d.feitas.some((f) => f.pares.length) ? `<button type="button" class="btn btn-sec" data-organizar>${ic('camera')} Organizar fotos</button>` : ''}
          <button type="button" class="btn btn-pri" data-apresentar>${ic('tela')} Apresentar</button>
          <button type="button" class="btn btn-sec" data-pdf>${ic('baixar')} PDF</button>
          <button type="button" class="btn btn-sec" data-pptx>${ic('baixar')} PowerPoint</button></div></div>
      ${k === atual ? `<p class="aviso">${ic('relogio')}<span>${Mes(k)} ainda não acabou: os números podem mudar até o fim do mês. Importe os chamados do SM antes de apresentar.</span></p>` : ''}
      <div class="bl-grade">${slides.map((s, i) => `<button type="button" class="bl-mini" data-ir="${i}" aria-label="Abrir o slide ${i + 1}"><div class="bl-escala">${s}</div><span>${i + 1}</span></button>`).join('')}</div>
    </div>`;
    escalar(el);
    el.querySelector('[data-mes]').onchange = (e) => { k = e.target.value; try { sessionStorage.setItem('prev-balanco-mes', k); } catch (x) { /* ok */ } el.innerHTML = esqueleto('Montando o balanço'); montar(); };
    el.querySelector('[data-apresentar]').onclick = () => apresentar(slides, 0);
    const org = el.querySelector('[data-organizar]'); if (org) org.onclick = () => organizarFotos(d, fotos, k, () => montar(false));
    el.querySelectorAll('[data-ir]').forEach((b) => { b.onclick = () => apresentar(slides, +b.dataset.ir); });
    const ocupado = async (bt, rot, fn) => { const t = bt.innerHTML; bt.disabled = true; bt.textContent = rot;
      try { await fn(); } catch (e) { toast('Não foi possível gerar: ' + (e?.message || e), 'erro'); } finally { bt.disabled = false; bt.innerHTML = t; } };
    el.querySelector('[data-pdf]').onclick = (e) => ocupado(e.currentTarget, 'Gerando PDF…', async () => {
      const blob = await pdfDeHtml(slides.join(''), { title: `Balanço da manutenção · ${Mes(k)}` }, { seletor: '.slide', formato: [338.67, 190.5], orientacao: 'landscape', w: 338.67, h: 190.5, escala: 1.5 });
      await salvarArquivo(`Balanço manutenção ${k}.pdf`, blob); toast('PDF gerado.'); });
    el.querySelector('[data-pptx]').onclick = (e) => ocupado(e.currentTarget, 'Gerando PowerPoint…', async () => {
      const blob = await gerarPptx(d, fotos, arranjo); await salvarArquivo(`Balanço manutenção ${k}.pptx`, blob); toast('PowerPoint gerado. Pode editar à vontade.'); });
  };
  await montar();
}
// escolher quais partes entram no balanço e em que ordem (não mexe no relatório assinado)
function organizarFotos(d, fotos, k, depois) {
  const arr = lerArranjo(k);
  const ordem = Object.fromEntries(d.feitas.filter((f) => f.pares.length).map((f) => [f.r.id, arr[f.r.id] ? [...arr[f.r.id]] : f.pares.map((_, i) => i)]));
  const fora = (f) => f.pares.map((_, i) => i).filter((i) => !ordem[f.r.id].includes(i));
  const mini = (u) => (u ? `<img src="${u}" alt="">` : '<i>sem foto</i>');
  const lista = () => d.feitas.filter((f) => f.pares.length).map((f) => `<section class="org-maq"><h3>${esc(f.codigo)} <small>${esc(f.m?.modelo || '')}</small></h3>
    <ol>${ordem[f.r.id].map((i, n) => { const p = f.pares[i]; return `<li><div class="org-ord"><button type="button" class="icone" data-mv="${f.r.id}:${n}:-1" ${n ? '' : 'disabled'} aria-label="Subir">▲</button><button type="button" class="icone" data-mv="${f.r.id}:${n}:1" ${n < ordem[f.r.id].length - 1 ? '' : 'disabled'} aria-label="Descer">▼</button></div>
      <span class="org-fotos">${mini(fotos[p.a])}${mini(fotos[p.d])}</span><b>${esc(p.t || 'Máquina')}</b><button type="button" class="btn btn-sec btn-sm" data-tira="${f.r.id}:${i}">Não mostrar</button></li>`; }).join('')}</ol>
    ${fora(f).length ? `<p class="org-fora">Fora do balanço: ${fora(f).map((i) => `<button type="button" class="chip" data-poe="${f.r.id}:${i}">${ic('plus')} ${esc(f.pares[i].t || 'Máquina')}</button>`).join('')}</p>` : ''}</section>`).join('');
  abrirModal({ titulo: 'Organizar fotos do balanço', largo: true, html: `<p class="sub">Escolha quais partes de cada máquina aparecem nos slides e em que ordem (até 3 por slide). O relatório assinado da preventiva não muda.</p>
    <div class="org" data-org>${lista()}</div><div class="f-btns"><button type="button" class="link" data-padrao>Voltar ao padrão</button><button type="button" class="btn btn-pri" data-salvar>Salvar</button></div>`,
  onAbrir: (c, fechar) => {
    const box = c.querySelector('[data-org]');
    box.onclick = (e) => { const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.mv) { const [id, n, dl] = b.dataset.mv.split(':'), o = ordem[id], i = +n, j = i + +dl; [o[i], o[j]] = [o[j], o[i]]; }
      else if (b.dataset.tira) { const [id, i] = b.dataset.tira.split(':'); ordem[id] = ordem[id].filter((x) => x !== +i); }
      else if (b.dataset.poe) { const [id, i] = b.dataset.poe.split(':'); ordem[id].push(+i); }
      else return;
      box.innerHTML = lista(); };
    c.querySelector('[data-padrao]').onclick = () => { gravarArranjo(k, {}); (fechar || (() => c.closest('.modal-fundo')?.remove()))(); depois(); };
    c.querySelector('[data-salvar]').onclick = () => { gravarArranjo(k, ordem); (fechar || (() => c.closest('.modal-fundo')?.remove()))(); depois(); toast('Fotos organizadas.'); };
  } });
}
// miniaturas: cada slide (1280 px) encolhido para a largura do cartão
function escalar(el) {
  const ro = new ResizeObserver((es) => es.forEach((e) => e.target.style.setProperty('--k', e.contentRect.width / 1280)));
  el.querySelectorAll('.bl-mini').forEach((m) => ro.observe(m));
}

// ---------- apresentação em tela cheia ----------
function apresentar(slides, i0 = 0) {
  let i = i0;
  const cena = document.createElement('div'); cena.className = 'bl-show'; cena.tabIndex = -1;
  cena.innerHTML = `<div class="bl-show-palco"><div class="bl-show-escala"></div></div>
    <div class="bl-show-barra"><button type="button" data-ant aria-label="Slide anterior">‹</button><span data-n></span><button type="button" data-prox aria-label="Próximo slide">›</button><button type="button" data-sair aria-label="Sair da apresentação">${ic('x')}</button></div><i class="bl-show-prog"></i>`;
  document.body.append(cena); document.body.classList.add('sem-rolagem');
  const palco = cena.querySelector('.bl-show-escala');
  const ajustar = () => cena.style.setProperty('--k', Math.min(innerWidth / 1280, innerHeight / 720));
  const ir = (n) => { i = Math.max(0, Math.min(slides.length - 1, n)); palco.innerHTML = slides[i]; cena.querySelector('[data-n]').textContent = `${i + 1} / ${slides.length}`; cena.querySelector('.bl-show-prog').style.width = `${(i + 1) / slides.length * 100}%`; };
  const sair = async () => { removeEventListener('keydown', tecla); removeEventListener('resize', ajustar); try { if (document.fullscreenElement) await document.exitFullscreen(); } catch (e) { /* ok */ } cena.remove(); document.body.classList.remove('sem-rolagem'); };
  const tecla = (e) => {
    if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); ir(i + 1); }
    else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); ir(i - 1); }
    else if (e.key === 'Home') ir(0); else if (e.key === 'End') ir(slides.length - 1);
    else if (e.key === 'Escape') sair();
  };
  addEventListener('keydown', tecla); addEventListener('resize', ajustar);
  cena.querySelector('[data-ant]').onclick = () => ir(i - 1);
  cena.querySelector('[data-prox]').onclick = () => ir(i + 1);
  cena.querySelector('[data-sair]').onclick = sair;
  cena.querySelector('.bl-show-palco').onclick = (e) => ir(e.clientX > innerWidth / 3 ? i + 1 : i - 1);
  ajustar(); ir(i); cena.focus();
  cena.requestFullscreen?.().catch(() => {});
}
