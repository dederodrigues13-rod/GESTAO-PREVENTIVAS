-- =====================================================================
-- 06 · Tratativas das corretivas (plano de ação de um problema recorrente)
-- Problema (máquina + sistema + chamados do SM) → por que aconteceu →
-- o que foi feito (ações, compras) → evidências → funcionou? (eficácia)
-- → o que muda daqui pra frente (lição aprendida). Eficácia: 90 dias.
-- =====================================================================
create table if not exists public.tratativas (
  id uuid primary key default gen_random_uuid(),
  maquina text not null,                    -- código (VTIA 13), FORNOS ou SEM
  sistema text,                             -- sistema do Pareto (Prensa, Jato…)
  titulo text not null,                     -- o problema, em uma linha
  descricao text,                           -- o que aconteceu
  chamados int[] not null default '{}',     -- OMs do SM ligadas ao problema
  causa text,                               -- causa raiz
  porques jsonb not null default '[]',      -- 5 porquês (opcional): [{ p, r }]
  acoes jsonb not null default '[]',        -- [{ o, quem, prazo, ref, status: aberta|feita, feita_em }]
  fotos jsonb not null default '[]',        -- evidências (bucket fotos): [{ p, leg }]
  licao text,                               -- o que muda daqui pra frente
  status text not null default 'aberta' check (status in ('aberta', 'andamento', 'eficacia', 'encerrada')),
  eficacia jsonb,                           -- { eficaz, obs, em, por }
  aberta_por text,
  aberta_em timestamptz not null default now(),
  encerrada_em timestamptz,
  atualizado_em timestamptz not null default now()
);
create index if not exists tratativas_maquina on public.tratativas (maquina, sistema);

drop trigger if exists tratativas_atualizada on public.tratativas;
create trigger tratativas_atualizada before update on public.tratativas for each row execute function public.corretiva_atualizada();

alter table public.tratativas enable row level security;
drop policy if exists "logins leem tratativas" on public.tratativas;
create policy "logins leem tratativas" on public.tratativas for select to authenticated using (public.tem_perfil());
-- só a gestão analisa e trata o problema (corretiva paliativa não é tratativa); todos leem
drop policy if exists "gestao cria tratativas" on public.tratativas;
create policy "gestao cria tratativas" on public.tratativas for insert to authenticated with check (public.e_gestao());
drop policy if exists "gestao atualiza tratativas" on public.tratativas;
create policy "gestao atualiza tratativas" on public.tratativas for update to authenticated using (public.e_gestao()) with check (public.e_gestao());
drop policy if exists "gerente apaga tratativas" on public.tratativas;
create policy "gerente apaga tratativas" on public.tratativas for delete to authenticated using (public.meu_perfil() = 'gerente');
revoke all on public.tratativas from anon;
