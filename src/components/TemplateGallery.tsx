import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Check, ZoomIn, Upload } from 'lucide-react';
import type { ResumeProfile, ResumeTemplateId, ResumeDesignConfig } from '../types';
import { RESUME_TEMPLATES, estimateA4PageFillPct, clampDesignConfig, templateArchetypeTags, templateIsPhotoCapable } from '../lib/resumeDesign';
import { analyzeResume } from '../wasm/engine';
import { buildSheetDocumentHtml } from '../../shared/resumeSheet.mjs';
import { getTemplatePreset } from '../lib/templatePresets';
import { customizationFromLegacy } from '../types/resumeCustomization';
import { AtsScorePill, AtsBreakdownDrawer } from './AtsBreakdown';

/** IntersectionObserver lazy-mounted thumbnail: the heavy self-laying-out
 *  document only compiles + mounts when the card scrolls into view — opening
 *  the 50-template gallery stays instantaneous. scale(0.298) live preview. */
function LazyTemplateThumb({ profile, design, templateId, thumbScale = 0.34 }: { profile: ResumeProfile; design: ResumeDesignConfig; templateId: string; thumbScale?: number }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const obs = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setVisible(true);
        obs.disconnect();
      }
    }, { rootMargin: '200px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  const srcDoc = useMemo(() => {
    if (!visible) return '';
    try {
      const preset = getTemplatePreset(templateId);
      const customization = preset
        ? { ...preset.customization, showPhoto: Boolean(profile.showPhoto) && preset.customization.showPhoto }
        : customizationFromLegacy(design, Boolean(profile.showPhoto));
      return buildSheetDocumentHtml(profile, customization);
    } catch {
      return '';
    }
  }, [visible, profile, design, templateId]);
  return (
    <div ref={hostRef} style={thumbScale === 1 ? { width: 794, height: 1123 } : { transform: `scale(${thumbScale})`, transformOrigin: 'top left', width: 794, height: 1123 }} className="bg-white shadow-sm pointer-events-none select-none" data-testid={`thumb-${templateId}`}>
      {visible && srcDoc ? (
        <iframe
          title=""
          srcDoc={srcDoc}
          style={{ width: 794, height: 1123, border: 'none', pointerEvents: 'none', display: 'block' }}
          tabIndex={-1}
          scrolling="no"
        />
      ) : null}
    </div>
  );
}

type ArchetypeFilter = 'all' | 'photo' | 'ats-pure' | 'sidebar' | 'minimal' | 'executive';

const ARCHETYPE_FILTERS: Array<{ id: ArchetypeFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'photo', label: 'With Photo' },
  { id: 'ats-pure', label: 'ATS Pure (No Photo)' },
  { id: 'sidebar', label: 'Sidebar' },
  { id: 'minimal', label: 'Minimal' },
  { id: 'executive', label: 'Executive' },
];

function matchesArchetype(tpl: (typeof RESUME_TEMPLATES)[number], filter: ArchetypeFilter): boolean {
  if (filter === 'all') return true;
  return templateArchetypeTags(tpl).includes(filter);
}

const LETTER = (i: number) => String.fromCharCode(65 + i);

/** Per-template readability: WASM ATS base adjusted down when the layout overflows one A4 page. */
export function templateReadability(profile: ResumeProfile, designId: string): number {
  const tpl = RESUME_TEMPLATES.find((t) => t.id === designId);
  if (!tpl) return 0;
  const base = analyzeResume(profile).atsScore;
  const fit = estimateA4PageFillPct(profile, tpl.config);
  const penalty = fit.status === 'overflow' ? Math.min(14, Math.round((fit.fillPct - 100) / 4)) : fit.status === 'light' ? 2 : 0;
  return Math.max(5, Math.min(99, Math.round(base - penalty)));
}

export function TemplateGallery({
  profile,
  selectedId,
  onSelect,
  onConfirm,
  confirmLabel,
  onImportResume,
  onApplyDesign,
}: {
  profile: ResumeProfile;
  selectedId: ResumeTemplateId | null;
  onSelect: (id: ResumeTemplateId) => void;
  onConfirm?: () => void;
  confirmLabel?: string;
  onImportResume?: () => void;
  /** one-click design fix from the ATS drawer — applies a patched config */
  onApplyDesign?: (config: ResumeDesignConfig) => void;
}) {
  const [filter, setFilter] = useState<ArchetypeFilter>('all');
  const [zoomId, setZoomId] = useState<ResumeTemplateId | null>(null);
  const [breakdownId, setBreakdownId] = useState<ResumeTemplateId | null>(null);

  const templates = useMemo(
    () => RESUME_TEMPLATES.filter((t) => matchesArchetype(t, filter)),
    [filter]
  );
  const scores = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of RESUME_TEMPLATES) map.set(t.id, templateReadability(profile, t.id));
    return map;
  }, [profile]);

  const zoomTemplate = zoomId ? RESUME_TEMPLATES.find((t) => t.id === zoomId) : null;
  const breakdownTemplate = breakdownId ? RESUME_TEMPLATES.find((t) => t.id === breakdownId) : null;
  // "More like this" — same-archetype siblings under the zoom preview (FlowCV pattern)
  const related = useMemo(() => {
    if (!zoomTemplate) return [];
    const tags = templateArchetypeTags(zoomTemplate);
    return RESUME_TEMPLATES.filter((t) => t.id !== zoomTemplate.id && templateArchetypeTags(t).some((a) => tags.includes(a))).slice(0, 4);
  }, [zoomTemplate]);

  return (
    <div className="h-full flex flex-col" data-testid="template-gallery">
      {/* Archetype filter pills */}
      <div className="flex items-center gap-2 flex-wrap mb-4">
        {ARCHETYPE_FILTERS.map((f) => {
          const count = f.id === 'all' ? RESUME_TEMPLATES.length : RESUME_TEMPLATES.filter((t) => matchesArchetype(t, f.id)).length;
          return (
            <button
              key={f.id}
              data-testid={`gallery-filter-${f.id}`}
              onClick={() => setFilter(f.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
                filter === f.id ? 'bg-[#0052CC] text-white' : 'bg-white border border-[#E2E8F0] text-[#475569] hover:border-[#0052CC]/50'
              }`}
            >
              {f.label} <span className="opacity-60">({count})</span>
            </button>
          );
        })}
        <span className="flex-1" />
        {onImportResume && (
          <button
            data-testid="gallery-import-resume"
            onClick={onImportResume}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#E2E8F0] bg-white text-xs font-medium text-[#475569] hover:border-[#0052CC]/50 hover:text-[#0052CC] transition-colors"
          >
            <Upload size={12} /> Import existing resume
          </button>
        )}
        {onConfirm && (
          <button
            data-testid="gallery-confirm"
            onClick={onConfirm}
            disabled={!selectedId}
            className="px-6 py-2.5 rounded-md bg-[#0052CC] text-white text-sm font-semibold hover:bg-[#0747A6] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {confirmLabel ?? 'Next: Predict Target Roles →'}
          </button>
        )}
      </div>

      {/* Pinterest-style masonry grid */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        <div className="columns-2 md:columns-3 xl:columns-4 gap-4 [column-fill:balance]">
          {templates.map((t, idx) => {
            const score = scores.get(t.id) ?? 0;
            const selected = selectedId === t.id;
            const letter = LETTER(RESUME_TEMPLATES.indexOf(t));
            void idx;
            return (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(idx * 0.02, 0.3) }}
                className="break-inside-avoid mb-4"
              >
                <div
                  data-testid={`gallery-card-${t.id}`}
                  data-selected={selected || undefined}
                  onClick={() => onSelect(t.id)}
                  className={`group relative cursor-pointer rounded-md bg-white border overflow-hidden transition-all duration-150 ${
                    selected
                      ? 'border-transparent shadow-[0_0_0_2.5px_#0052CC]'
                      : 'border-[#E2E8F0] hover:border-[#0052CC]/50 hover:shadow-md'
                  }`}
                >
                  {/* scaled live preview */}
                  <div className="relative bg-[#F1F3F5] p-2.5">
                    <div className="mx-auto overflow-hidden" style={{ width: 270, height: 382 }}>
                      <div className="transition-transform duration-300 ease-out group-hover:scale-[1.05] origin-top">
                        <LazyTemplateThumb profile={profile} design={clampDesignConfig(t.config)} templateId={t.id} />
                      </div>
                    </div>
                    {/* zoom button */}
                    <button
                      data-testid={`gallery-zoom-${t.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setZoomId(t.id);
                      }}
                      className="absolute top-3.5 right-3.5 w-7 h-7 rounded-md bg-white/95 border border-[#E2E8F0] text-[#475569] opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center hover:text-[#0052CC]"
                      title="Inspect full size"
                    >
                      <ZoomIn size={13} />
                    </button>
                    {/* selected check */}
                    {selected && (
                      <span className="absolute top-3.5 left-3.5 w-6 h-6 rounded-full bg-[#0052CC] text-white flex items-center justify-center">
                        <Check size={13} strokeWidth={2.6} />
                      </span>
                    )}
                  </div>
                  {/* card meta */}
                  <div className="px-3 py-2.5 flex items-center gap-2">
                    <span className={`w-5.5 h-5.5 min-w-[22px] h-[22px] rounded text-[10px] font-bold flex items-center justify-center ${selected ? 'bg-[#0052CC] text-white' : 'bg-[#F1F3F5] text-[#475569]'}`}>
                      {letter}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold text-[#0F172A] truncate">Resume {letter} — {t.name}</div>
                      <div className="text-[10px] text-[#475569] truncate">{t.category} · {t.tagline}</div>
                    </div>
                    <span
                      data-testid={`gallery-phototag-${t.id}`}
                      className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 uppercase tracking-wide ${
                        templateIsPhotoCapable(t) ? 'bg-[#EBF4FF] text-[#0052CC]' : 'bg-[#F1F3F5] text-[#475569]'
                      }`}
                      title={templateIsPhotoCapable(t) ? 'Renders your headshot' : 'Photo-free, maximum ATS parse compatibility'}
                    >
                      {templateIsPhotoCapable(t) ? 'Photo' : 'ATS-Pure'}
                    </span>
                    <AtsScorePill score={score} testId={`gallery-ats-${t.id}`} onClick={() => setBreakdownId(t.id)} />
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Zoom inspection modal */}
      <AnimatePresence>
        {zoomTemplate && (
          <>
            <motion.button
              aria-label="Close preview"
              className="fixed inset-0 z-[60] bg-[#0F172A]/40 cursor-default"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setZoomId(null)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 320, damping: 30 }}
              className="fixed z-[61] inset-x-0 top-[4vh] mx-auto w-[min(680px,calc(100vw-48px))] max-h-[92vh] overflow-y-auto rounded-lg bg-white shadow-2xl"
              data-testid="gallery-zoom-modal"
            >
              <div className="sticky top-0 z-10 flex items-center gap-2 px-4 py-3 bg-white border-b border-[#E2E8F0]">
                <span className="w-6 h-6 rounded bg-[#0052CC] text-white text-[11px] font-bold flex items-center justify-center">
                  {LETTER(RESUME_TEMPLATES.indexOf(zoomTemplate))}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold text-[#0F172A]">{zoomTemplate.name}</div>
                  <div className="text-[11px] text-[#475569] flex items-center gap-2 mt-0.5">
                    {zoomTemplate.category}
                    <AtsScorePill score={scores.get(zoomTemplate.id) ?? 0} testId="gallery-zoom-ats" onClick={() => setBreakdownId(zoomTemplate.id)} />
                  </div>
                </div>
                <button
                  onClick={() => {
                    onSelect(zoomTemplate.id);
                    setZoomId(null);
                  }}
                  className="px-4 py-1.5 rounded-md bg-[#0052CC] text-white text-xs font-semibold hover:bg-[#0747A6]"
                >
                  Select this template
                </button>
                <button onClick={() => setZoomId(null)} className="w-8 h-8 rounded-md text-[#475569] hover:bg-[#F1F3F5] flex items-center justify-center">
                  <X size={15} />
                </button>
              </div>
              <div className="p-4 bg-[#F1F3F5]">
                <div className="mx-auto bg-white shadow-md overflow-hidden" style={{ width: 556, height: 786 }}>
                  <div style={{ transform: 'scale(0.7)', transformOrigin: 'top left', width: 794, height: 1123 }}>
                    <LazyTemplateThumb profile={profile} design={clampDesignConfig(zoomTemplate.config)} templateId={zoomTemplate.id} thumbScale={1} />
                  </div>
                </div>
                {related.length > 0 && (
                  <div className="mt-4">
                    <div className="text-[10px] font-mono font-semibold uppercase tracking-widest text-[#475569] mb-2">More like this</div>
                    <div className="flex gap-3">
                      {related.map((t) => (
                        <button
                          key={t.id}
                          data-testid={`gallery-related-${t.id}`}
                          onClick={() => setZoomId(t.id)}
                          className="group flex-1 min-w-0 text-left"
                          title={`${t.name} — ${t.category}`}
                        >
                          <div className="overflow-hidden rounded border border-[#E2E8F0] bg-white group-hover:border-[#0052CC]/60 transition-colors" style={{ height: 129 }}>
                            <LazyTemplateThumb profile={profile} design={clampDesignConfig(t.config)} templateId={t.id} thumbScale={0.115} />
                          </div>
                          <div className="mt-1 text-[10px] text-[#475569] truncate group-hover:text-[#0052CC]">{t.name}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ATS check-by-check breakdown — shared by card pills and the zoom header */}
      <AtsBreakdownDrawer
        open={breakdownTemplate !== null}
        onClose={() => setBreakdownId(null)}
        profile={profile}
        design={clampDesignConfig(breakdownTemplate?.config ?? {})}
        onSwitchToSingleColumn={
          onApplyDesign && breakdownTemplate && (breakdownTemplate.config.columns ?? 'one') !== 'one'
            ? () => {
                onApplyDesign({ ...clampDesignConfig(breakdownTemplate.config), columns: 'one' });
                setBreakdownId(null);
              }
            : undefined
        }
      />
    </div>
  );
}
