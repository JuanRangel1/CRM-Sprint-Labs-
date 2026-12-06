import { KeyRound, LockKeyhole, ScrollText, ShieldCheck, Stethoscope } from 'lucide-react';

const trust = [
  {
    icon: LockKeyhole,
    label: 'Os dados de cada clínica ficam isolados e protegidos',
  },
  { icon: ScrollText, label: 'Todo acesso a dados sensíveis fica registrado' },
  { icon: ShieldCheck, label: 'Pronto para a LGPD: exportação e anonimização' },
];

const navItems = ['Painel', 'Agenda', 'Pacientes', 'Financeiro'];
const kpis = ['Consultas hoje', 'Próximos 7 dias', 'Pacientes ativos'];
const bars = [78, 46, 62, 30, 54, 38, 22];

/** Miniatura ilustrativa do painel: só formas e poucos rótulos, sem dados reais. */
function DashboardMock() {
  return (
    <div className="relative mt-10 [@media(max-height:720px)]:hidden">
      <div className="flex overflow-hidden rounded-2xl border border-white bg-white/90 shadow-xl shadow-teal-900/10 backdrop-blur">
        {/* Barra lateral */}
        <div className="w-32 shrink-0 space-y-1 border-r bg-white p-3">
          <div className="mb-3 flex items-center gap-1.5">
            <span className="h-4 w-4 rounded bg-primary" />
            <span className="h-2 w-14 rounded-full bg-primary/40" />
          </div>
          {navItems.map((item, i) => (
            <div key={item} className={`flex items-center gap-2 rounded-md px-2 py-1.5 ${i === 0 ? 'bg-teal-50' : ''}`}>
              <span className={`h-2.5 w-2.5 rounded-[3px] ${i === 0 ? 'bg-primary' : 'bg-slate-300'}`} />
              <span className={`text-[10px] font-medium ${i === 0 ? 'text-primary' : 'text-slate-500'}`}>{item}</span>
            </div>
          ))}
          {[44, 36, 40].map((w, i) => (
            <div key={i} className="flex items-center gap-2 px-2 py-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px] bg-slate-200" />
              <span className="h-1.5 rounded-full bg-slate-200" style={{ width: w }} />
            </div>
          ))}
        </div>

        {/* Conteúdo */}
        <div className="min-w-0 flex-1 space-y-3 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-900">Painel</p>
              <span className="block h-1.5 w-24 rounded-full bg-slate-200" />
            </div>
            <span className="h-6 w-6 rounded-full bg-teal-100" />
          </div>

          <div className="grid grid-cols-3 gap-2">
            {kpis.map((label, i) => (
              <div key={label} className="rounded-lg border bg-white p-2.5">
                <p className="truncate text-[9px] text-muted">{label}</p>
                <span
                  className={`mt-2 block h-3.5 rounded-full ${i === 0 ? 'w-8 bg-primary' : 'w-6 bg-slate-800/80'}`}
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-5 gap-2">
            <div className="col-span-3 rounded-lg border bg-white p-2.5">
              <p className="text-[9px] font-medium text-slate-700">Consultas nos próximos 7 dias</p>
              <div className="mt-2 flex h-20 items-end gap-1.5 border-b border-dashed">
                {bars.map((h, i) => (
                  <span
                    key={i}
                    className={`flex-1 rounded-t-sm ${i === 0 ? 'bg-primary' : 'bg-teal-200'}`}
                    style={{ height: `${h}%` }}
                  />
                ))}
              </div>
            </div>
            <div className="col-span-2 rounded-lg border bg-white p-2.5">
              <p className="text-[9px] font-medium text-slate-700">Hoje</p>
              <ul className="mt-2 space-y-2">
                {[0, 1, 2].map((i) => (
                  <li key={i} className="flex items-center gap-1.5">
                    <span className="h-4 w-4 shrink-0 rounded-full bg-teal-100" />
                    <span className="flex-1 space-y-1">
                      <span className="block h-1.5 w-full rounded-full bg-slate-300" />
                      <span className="block h-1 w-2/3 rounded-full bg-slate-200" />
                    </span>
                    <span className="h-2.5 w-5 rounded-full bg-slate-100" />
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      <div className="absolute -bottom-5 -right-4 flex items-center gap-2 rounded-xl border bg-white px-3.5 py-2.5 shadow-lg">
        <KeyRound className="h-4 w-4 text-primary" />
        <span className="text-xs font-medium text-slate-900">Cada pessoa vê só o que lhe cabe</span>
      </div>
    </div>
  );
}

function ShowcasePanel() {
  return (
    <aside
      aria-hidden
      className="relative hidden overflow-hidden bg-gradient-to-br from-teal-50 via-white to-teal-100 p-12 lg:flex lg:flex-col lg:justify-center"
    >
      <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-teal-200/40 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-teal-300/30 blur-3xl" />
      {/* Marca d'água SprintLabs: o PNG serve de máscara, então a cor vem do tema (bg-primary) */}
      <div
        className="pointer-events-none absolute -bottom-16 -right-16 h-[34rem] w-[34rem] bg-primary opacity-[0.05]"
        style={{
          maskImage: 'url(/brand/sprintlabs-icon.png)',
          WebkitMaskImage: 'url(/brand/sprintlabs-icon.png)',
          maskSize: 'contain',
          WebkitMaskSize: 'contain',
          maskRepeat: 'no-repeat',
          WebkitMaskRepeat: 'no-repeat',
          maskPosition: 'center',
          WebkitMaskPosition: 'center',
        }}
      />

      <p className="absolute bottom-8 right-12 text-xs text-muted">
        © {new Date().getFullYear()} SprintLabs. Todos os direitos reservados.
      </p>

      <div className="relative mx-auto w-full max-w-xl">
        <h2 className="text-4xl font-bold leading-tight tracking-tight text-slate-900">
          Menos burocracia,
          <br />
          <span className="text-primary">mais tempo para cuidar.</span>
        </h2>
        <p className="mt-4 text-base text-muted">
          Agenda, pacientes, financeiro e muito mais, tudo integrado para sua equipe trabalhar sem planilhas e sem
          retrabalho.
        </p>

        <DashboardMock />

        <ul className="mt-14 space-y-2.5 [@media(max-height:720px)]:mt-8">
          {trust.map(({ icon: Icon, label }) => (
            <li key={label} className="flex items-center gap-2.5 text-sm text-slate-700">
              <Icon className="h-4 w-4 text-primary" />
              {label}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen bg-card lg:h-screen lg:grid-cols-2">
      <div className="flex min-h-screen flex-col items-center px-6 sm:px-10 lg:h-full lg:min-h-0 lg:overflow-y-auto">
        {/* Abaixo de lg o logo e o formulário formam um bloco centrado; em lg o logo fica no topo da coluna */}
        <div className="flex w-full flex-1 flex-col items-center justify-center gap-12 py-10 lg:justify-start lg:gap-0 lg:py-0">
          <header className="w-full max-w-sm lg:pt-6">
            <div className="flex items-center gap-2.5 text-primary">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 ring-1 ring-teal-100">
                <Stethoscope aria-hidden className="h-5 w-5" />
              </span>
              <span className="text-lg font-bold tracking-tight">CRMCLINICAS</span>
            </div>
          </header>

          <main className="flex w-full max-w-sm flex-col justify-center lg:flex-1 lg:py-3">{children}</main>
        </div>

        <footer className="flex w-full max-w-sm flex-col gap-2 pb-6 text-xs text-muted">
          <p className="flex items-start gap-1.5 [@media(max-height:760px)]:lg:hidden">
            <LockKeyhole aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" />
            Ambiente protegido: cada clínica enxerga apenas os próprios dados.
          </p>
          <p className="lg:hidden">© {new Date().getFullYear()} SprintLabs. Todos os direitos reservados.</p>
        </footer>
      </div>
      <ShowcasePanel />
    </div>
  );
}
