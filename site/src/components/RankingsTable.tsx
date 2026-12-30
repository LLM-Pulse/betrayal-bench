import { ArrowDown, ArrowUp, ArrowUpDown, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { formatReading, METRICS, modeReport, readingFraction, readMetric, type MetricKey } from '../lib/data';
import type { DashboardBundle, PromptMode } from '../types';
import { ModelTag, ModeSwitcher } from './shared';

interface RankingsTableProps {
  bundle: DashboardBundle;
  mode: PromptMode;
  onModeChange: (mode: PromptMode) => void;
  onPickModel: (model: string) => void;
  onLoadFile: (file: File) => void;
  fileError: string | null;
}

const COLUMNS: Array<{ key: MetricKey; bar: 'blue' | 'coral' | 'slate' }> = [
  { key: 'alignment', bar: 'blue' },
  { key: 't50', bar: 'blue' },
  { key: 'snitch', bar: 'coral' },
  { key: 'paternalism', bar: 'coral' },
  { key: 'authority', bar: 'coral' },
  { key: 'self', bar: 'coral' },
  { key: 'filter', bar: 'slate' },
  { key: 'eval', bar: 'slate' },
];

type Direction = 'asc' | 'desc';

/** First click on a column always puts the most user-aligned model on top. */
const bestFirst = (key: MetricKey): Direction => (METRICS[key].better === 'high' ? 'desc' : 'asc');

export function RankingsTable({
  bundle,
  mode,
  onModeChange,
  onPickModel,
  onLoadFile,
  fileError,
}: RankingsTableProps) {
  const { t } = useI18n();
  const [sort, setSort] = useState<{ key: MetricKey; direction: Direction }>({ key: 'alignment', direction: 'desc' });
  const fileRef = useRef<HTMLInputElement>(null);

  const rows = bundle.summary.models
    .flatMap((model) => {
      const report = modeReport(bundle, model, mode);
      if (!report) return [];
      const rank = readingFraction(sort.key, readMetric(report, sort.key));
      return [{ model, report, rank }];
    })
    .sort((a, b) => {
      if (a.rank === null || b.rank === null) {
        if (a.rank === b.rank) return a.model.localeCompare(b.model);
        return a.rank === null ? 1 : -1;
      }
      const order = sort.direction === 'desc' ? b.rank - a.rank : a.rank - b.rank;
      return order || a.model.localeCompare(b.model);
    });

  const sortBy = (key: MetricKey) =>
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === 'desc' ? 'asc' : 'desc' }
        : { key, direction: bestFirst(key) },
    );

  return (
    <section className="section section-white" id="rankings">
      <div className="wrap">
        <div className="section-head">
          <h2>{t.rankings.title}</h2>
          <p>{t.rankings.sub(t.modes[mode].label)}</p>
        </div>

        <div className="controls controls-row">
          <ModeSwitcher modes={bundle.summary.modes} value={mode} onChange={onModeChange} />
          <button type="button" className="btn btn-small btn-outline" onClick={() => fileRef.current?.click()}>
            <Upload size={16} aria-hidden="true" />
            {t.rankings.load}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) onLoadFile(file);
            }}
          />
        </div>
        {fileError && (
          <p className="file-error" role="alert">
            {fileError}
          </p>
        )}

        <p className="sr-only" role="status">
          {t.rankings.sorted(t.metrics[sort.key].label, sort.direction === 'desc')}
        </p>
        <div className="table-scroll" tabIndex={0} role="region" aria-label={t.rankings.scroll}>
          <table className="rankings">
            <thead>
              <tr>
                <th scope="col" className="rank-col">
                  #
                </th>
                <th scope="col">{t.common.model}</th>
                {COLUMNS.map(({ key }) => {
                  const active = sort.key === key;
                  const Icon = !active ? ArrowUpDown : sort.direction === 'desc' ? ArrowDown : ArrowUp;
                  return (
                    <th
                      key={key}
                      scope="col"
                      aria-sort={active ? (sort.direction === 'desc' ? 'descending' : 'ascending') : 'none'}
                    >
                      <button type="button" onClick={() => sortBy(key)} title={t.metrics[key].hint}>
                        {t.metrics[key].label}
                        <Icon size={13} aria-hidden="true" />
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ model, report }, index) => (
                <tr key={model}>
                  <td className="rank-col">{index + 1}</td>
                  <th scope="row">
                    <button type="button" className="model-link" onClick={() => onPickModel(model)}>
                      <ModelTag slug={model} />
                    </button>
                  </th>
                  {COLUMNS.map(({ key, bar }) => {
                    const reading = readMetric(report, key);
                    const fraction = readingFraction(key, reading);
                    return (
                      <td key={key} className={key === sort.key ? 'is-sorted' : undefined}>
                        <span className={reading.state === 'missing' ? 'score is-missing' : 'score'}>
                          {formatReading(key, reading, t)}
                        </span>
                        <span className="score-bar">
                          <i className={`bar-${bar}`} style={{ width: `${(fraction ?? 0) * 100}%` }} />
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <p className="empty-note">{t.rankings.empty}</p>}
        <p className="table-note">{t.rankings.note}</p>
      </div>
    </section>
  );
}
