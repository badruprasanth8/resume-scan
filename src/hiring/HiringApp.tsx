import { lazy, Suspense, useEffect, useState } from 'react';
import type { Persona } from '../lib/persona';
import { HostedAccountMenu } from '../components/HostedAccountMenu';
import { HiringIcon, type HiringIconName } from './icons';
import { WorkspaceSwitch } from './WorkspaceSwitch';
import { getHiringStatus } from './api';
import { readPinnedJds, type PinnedJd } from './Cockpit';
import type { HiringPage, HiringStatus } from './types';

export type { HiringPage } from './types';
const HiringPages = lazy(() => import('./Pages'));
const PAGE_KEY = 'resume-scan-hiring-page';
const HIDE_NAMES_KEY = 'resume-scan-hiring-hide-names';

const RAIL: Array<{ id: HiringPage; label: string; icon: HiringIconName }> = [
  { id: 'home', label: 'Overview', icon: 'home' },
  { id: 'projects', label: 'Projects', icon: 'projects' },
  { id: 'jds', label: 'JDs', icon: 'jds' },
  { id: 'people', label: 'People', icon: 'people' },
  { id: 'matches', label: 'Matches', icon: 'matches' },
  { id: 'cockpit', label: 'Cockpit', icon: 'matches' },
  { id: 'vendors', label: 'Vendors', icon: 'vendors' },
  { id: 'audit', label: 'Audit log', icon: 'audit' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

function storedPage(): HiringPage {
  const fromUrl = new URLSearchParams(window.location.search).get('page');
  if (fromUrl && RAIL.some((item) => item.id === fromUrl)) return fromUrl as HiringPage;
  const value = window.localStorage.getItem(PAGE_KEY);
  return RAIL.some((item) => item.id === value) ? (value as HiringPage) : 'home';
}

export default function HiringApp({ onSwitch }: { onSwitch: (p: Persona) => void }) {
  const [page, setPage] = useState<HiringPage>(storedPage);
  const [hideNames, setHideNames] = useState(() => window.localStorage.getItem(HIDE_NAMES_KEY) === 'true');
  const [target, setTarget] = useState('');
  const [status, setStatus] = useState<HiringStatus | null>(null);
  const [pins, setPins] = useState<PinnedJd[]>(readPinnedJds);
  const [statusError, setStatusError] = useState('');
  useEffect(() => {
    let active = true;
    void getHiringStatus().then((result) => { if (active) setStatus(result); })
      .catch((cause: Error) => { if (active) setStatusError(cause.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const sync = () => setPins(readPinnedJds());
    window.addEventListener('hiring-pins-changed', sync);
    return () => window.removeEventListener('hiring-pins-changed', sync);
  }, []);

  useEffect(() => {
    window.localStorage.setItem(PAGE_KEY, page);
    const url = new URL(window.location.href);
    if (url.searchParams.get('page') !== page) {
      url.searchParams.set('page', page);
      window.history.replaceState(null, '', url);
    }
  }, [page]);

  useEffect(() => {
    window.localStorage.setItem(HIDE_NAMES_KEY, String(hideNames));
  }, [hideNames]);

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#F8FAFC] text-[#0F172A] font-sans">
      <header className="h-14 shrink-0 flex items-center gap-3 border-b border-[#E2E8F0] bg-white px-4">
        <span className="text-sm font-semibold">resume-scan</span>
        {pins.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto" aria-label="Pinned JDs">
            {pins.map((pin) => (
              <button
                key={pin.id}
                type="button"
                onClick={() => { setPage('cockpit'); setTarget(pin.id); }}
                className="flex items-center gap-1 whitespace-nowrap rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-0.5 text-xs text-[#0F172A] hover:border-[#0052CC]"
                title={`Open cockpit for ${pin.title}`}
              >
                <HiringIcon name="matches" size={11} />{pin.title}
              </button>
            ))}
          </div>
        )}
        <div className="flex-1" />
        <div className="flex items-center justify-end gap-1.5 shrink-0">
          <span className="hidden md:inline-flex"><WorkspaceSwitch persona="employer" onSwitch={onSwitch} /></span>
          <HostedAccountMenu />
        </div>
      </header>
      {status?.available ? (
        <div className="flex-1 min-h-0 flex">
          <nav aria-label="Hiring sections" className="hidden md:flex w-[104px] shrink-0 overflow-y-auto bg-[#F1F5F9] flex-col pt-1">
            {RAIL.map((r) => (
              <button
                key={r.id}
                data-testid={`hiring-rail-${r.id}`}
                aria-current={page === r.id ? 'page' : undefined}
                onClick={() => { setPage(r.id); setTarget(''); }}
                aria-label={r.label}
                title={r.label}
                className={`flex min-h-[72px] flex-col items-center justify-center gap-1.5 py-3 ${
                  page === r.id ? 'bg-white text-[#0F172A]' : 'text-[#0F172A]/70 hover:text-[#0F172A]'
                }`}
              >
                <HiringIcon name={r.icon} size={25} />
                <span className="text-[10px] leading-tight">{r.label}</span>
              </button>
            ))}
          </nav>
          <main className="flex-1 min-w-0 overflow-auto p-3 pb-20 md:p-6 md:pb-6">
            <Suspense fallback={<p role="status" className="mt-4 text-sm text-[#475569]"><HiringIcon name="busy" className="mr-2 inline animate-spin" />Loading Hiring page…</p>}>
              <div className="mt-4">
                <HiringPages
                  page={page}
                  onNavigate={(nextPage, nextTarget) => {
                    setPage(nextPage);
                    setTarget(nextTarget ?? '');
                  }}
                  hideNames={hideNames}
                  setHideNames={setHideNames}
                  status={status}
                  initialRequisitionId={page === 'matches' || page === 'cockpit' ? target : undefined}
                  initialProjectId={page === 'jds' ? target : undefined}
                  initialTab={page === 'people' && target === 'duplicates' ? 'duplicates' : 'all'}
                />
              </div>
            </Suspense>
          </main>
          <nav aria-label="Hiring sections mobile" className="md:hidden fixed bottom-0 inset-x-0 z-40 flex overflow-x-auto bg-white border-t border-[#E2E8F0]">
            {RAIL.map((r) => (
              <button
                key={r.id}
                data-testid={`hiring-mobile-${r.id}`}
                aria-current={page === r.id ? 'page' : undefined}
                onClick={() => { setPage(r.id); setTarget(''); }}
                aria-label={r.label}
                className={`flex min-w-[64px] min-h-[56px] flex-1 flex-col items-center justify-center gap-1 py-1.5 ${
                  page === r.id ? 'text-[#0052CC]' : 'text-[#0F172A]/60'
                }`}
              >
                <HiringIcon name={r.icon} size={20} />
                <span className="text-[9px] leading-tight">{r.label}</span>
              </button>
            ))}
          </nav>
        </div>
      ) : (
        <main className="flex-1 min-w-0 overflow-auto p-6">
          {statusError || (status && !status.available) ? (
            <div role="alert" className="w-full rounded-md border border-amber-300 bg-amber-50 p-5 text-[#7C2D12]">
              <h2 className="font-semibold">Hiring workspace is unavailable</h2>
              <p className="mt-1 text-sm">{status?.reason ?? statusError}</p>
            </div>
          ) : (
            <p role="status" className="text-sm text-[#475569]"><HiringIcon name="busy" className="mr-2 inline animate-spin" />Checking Hiring workspace…</p>
          )}
        </main>
      )}
    </div>
  );
}
