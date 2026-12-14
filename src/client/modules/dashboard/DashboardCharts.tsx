import { useEffect, useRef, useState } from 'react';
import {
  chartPalette,
  loadChartJs,
  type ChartInstance,
  type ChartPlugin,
  type ClickElement,
  type TooltipContext,
  type TooltipItem,
} from '../../lib/chartjs';
import { money, moneyCompact } from '../../lib/format';
import { useTheme } from '../../hooks/useTheme';
import type { Currency } from '@shared/finance/types';

export interface MonthlyItem {
  month: string;
  disbursedCents: number;
  collectedCents: number;
  dueLoans: number;
  paidLoans: number;
}

function monthFull(month: string): string {
  const label = new Date(`${month}-01T12:00:00Z`).toLocaleDateString('es-NI', { month: 'long' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function monthLong(month: string): string {
  const label = new Date(`${month}-01T12:00:00Z`).toLocaleDateString('es-NI', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function compactMoney(value: number, currency: Currency): string {
  return moneyCompact(value, currency).replace(/\.00(?=\s|$)/, '');
}

function formatPercent(percent: number): string {
  return `${percent.toLocaleString('es-NI', { maximumFractionDigits: 1 })}%`;
}

function recoveryPercent(collectedCents: number, disbursedCents: number): string {
  if (disbursedCents <= 0) return 'Sin colocación';
  return formatPercent(Math.min((collectedCents / disbursedCents) * 100, 100));
}

function loanPercent(dueLoans: number, paidLoans: number): string {
  if (dueLoans <= 0) return '—';
  return formatPercent(Math.min((paidLoans / dueLoans) * 100, 100));
}

interface MonthlyBarChartProps {
  items: MonthlyItem[];
  currency: Currency;
  onSelectMonth: (month: string) => void;
}

/** Barras con Chart.js: colocación vs. cobranza. */
export function MonthlyBarChart({ items, currency, onSelectMonth }: MonthlyBarChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<ChartInstance | null>(null);
  const selectRef = useRef(onSelectMonth);
  const { isGold } = useTheme();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  selectRef.current = onSelectMonth;

  useEffect(() => {
    let cancelled = false;

    loadChartJs()
      .then((Chart) => {
        if (cancelled || !canvasRef.current) return;

        chartRef.current?.destroy();
        const colors = chartPalette();

        const percentLabels: ChartPlugin = {
          id: 'percent-labels',
          afterDatasetsDraw: (chartInstance) => {
            const ctx = chartInstance.ctx;
            const collected = chartInstance.getDatasetMeta?.(1)?.data;
            if (!ctx || !collected) return;

            ctx.save();
            ctx.textAlign = 'center';
            ctx.font = `600 10px ${colors.font}`;
            items.forEach((item, index) => {
              if (item.disbursedCents <= 0) return;
              const collectedBar = collected[index];
              if (!collectedBar) return;

              const label = recoveryPercent(item.collectedCents, item.disbursedCents);
              const barHeight = (collectedBar.base ?? collectedBar.y) - collectedBar.y;
              if (barHeight >= 20) {
                ctx.textBaseline = 'top';
                ctx.fillStyle = colors.text;
                ctx.fillText(label, collectedBar.x, collectedBar.y + 6);
              } else {
                ctx.textBaseline = 'bottom';
                ctx.fillStyle = item.collectedCents >= item.disbursedCents ? colors.accent : colors.textFaint;
                ctx.fillText(label, collectedBar.x, Math.max(chartInstance.chartArea?.top ?? 0, collectedBar.y - 4));
              }
            });
            ctx.restore();
          },
        };

        chartRef.current = new Chart(canvasRef.current, {
          type: 'bar',
          plugins: [percentLabels],
          data: {
            labels: items.map((item) => monthFull(item.month)),
            datasets: [
              {
                label: 'Colocado',
                data: items.map((item) => item.disbursedCents),
                backgroundColor: colors.muted,
                borderRadius: 4,
                maxBarThickness: 32,
              },
              {
                label: 'Cobrado',
                data: items.map((item) => item.collectedCents),
                backgroundColor: colors.accent,
                borderRadius: 4,
                maxBarThickness: 32,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 400 },
            layout: { padding: { top: 18 } },
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: { display: false },
              tooltip: {
                backgroundColor: colors.surface,
                titleColor: colors.text,
                bodyColor: colors.text,
                footerColor: colors.text,
                borderColor: colors.border,
                borderWidth: 1,
                padding: 10,
                displayColors: true,
                callbacks: {
                  title: (tooltipItems: TooltipItem[]) =>
                    monthLong(items[tooltipItems[0]?.dataIndex ?? 0]?.month ?? ''),
                  label: (context: TooltipContext) => {
                    const item = items[context.dataIndex ?? 0];
                    const base = `${context.dataset.label ?? ''}: ${money(Number(context.raw), currency)}`;
                    return item && context.dataset.label === 'Cobrado'
                      ? `${base} (${recoveryPercent(item.collectedCents, item.disbursedCents)})`
                      : base;
                  },
                  footer: (tooltipItems: TooltipItem[]) => {
                    const item = items[tooltipItems[0]?.dataIndex ?? 0];
                    if (!item) return '';
                    const due = item.dueLoans;
                    const paid = Math.min(item.paidLoans, due);
                    const missing = Math.max(due - paid, 0);
                    const missingPercent =
                      due > 0 ? formatPercent((missing / due) * 100) : '—';
                    return [
                      `Cobrados: ${paid} de ${due} préstamos (${loanPercent(due, paid)})`,
                      `Faltaron: ${missing} (${missingPercent})`,
                    ];
                  },
                },
              },
            },
            scales: {
              x: {
                border: { display: false },
                grid: { display: false },
                ticks: { color: colors.textFaint, font: { family: colors.font, size: 10 } },
              },
              y: {
                beginAtZero: true,
                border: { display: false },
                grid: { color: colors.border },
                ticks: {
                  color: colors.textFaint,
                  font: { family: colors.font, size: 10 },
                  callback: (value: string | number) => compactMoney(Number(value), currency),
                },
              },
            },
            onClick: (_event: unknown, elements: ClickElement[]) => {
              const index = elements[0]?.index;
              if (index !== undefined) selectRef.current(items[index]?.month ?? '');
            },
          },
        });

        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });

    return () => {
      cancelled = true;
      chartRef.current?.destroy();
      chartRef.current = null;
    };
    // isGold solo fuerza a releer los colores del tema.
  }, [items, currency, isGold]);

  return (
    <div className="chart-canvas-wrap">
      <canvas ref={canvasRef} role="img" aria-label={`Colocación y cobranza de los últimos ${items.length} meses`} />
      {status === 'loading' && <span className="chart-status">Cargando gráfica…</span>}
      {status === 'error' && (
        <span className="chart-status chart-status-error">No se pudo cargar Chart.js. Revisa tu conexión.</span>
      )}
    </div>
  );
}

interface PortfolioPieChartProps {
  currentCents: number;
  overdueCents: number;
  currency: Currency;
}

/** Pastel con Chart.js: composición de la cartera. */
export function PortfolioPieChart({ currentCents, overdueCents, currency }: PortfolioPieChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<ChartInstance | null>(null);
  const { isGold } = useTheme();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const total = currentCents + overdueCents;

  useEffect(() => {
    let cancelled = false;

    loadChartJs()
      .then((Chart) => {
        if (cancelled || !canvasRef.current) return;

        chartRef.current?.destroy();
        const colors = chartPalette();

        const percentLabels: ChartPlugin = {
          id: 'pie-percent-labels',
          afterDatasetsDraw: (chartInstance) => {
            const ctx = chartInstance.ctx;
            const arcs = chartInstance.getDatasetMeta?.(0)?.data;
            if (!ctx || !arcs || total <= 0) return;

            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = `700 12px ${colors.font}`;
            ctx.fillStyle = '#ffffff';
            ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
            ctx.shadowBlur = 3;
            [currentCents, overdueCents].forEach((value, index) => {
              const arc = arcs[index];
              if (!arc) return;
              const percent = (value / total) * 100;
              if (percent < 6) return;
              const angle = ((arc.startAngle ?? 0) + (arc.endAngle ?? 0)) / 2;
              const radius = ((arc.innerRadius ?? 0) + (arc.outerRadius ?? 0)) / 2;
              ctx.fillText(
                formatPercent(percent),
                arc.x + Math.cos(angle) * radius,
                arc.y + Math.sin(angle) * radius,
              );
            });
            ctx.restore();
          },
        };

        chartRef.current = new Chart(canvasRef.current, {
          type: 'pie',
          plugins: [percentLabels],
          data: {
            labels: ['Saldo vigente', 'Saldo en mora'],
            datasets: [
              {
                data: [currentCents, overdueCents],
                backgroundColor: [colors.accent, colors.danger],
                borderColor: colors.surface,
                borderWidth: 2,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 400 },
            plugins: {
              legend: { display: false },
              tooltip: {
                backgroundColor: colors.surface,
                titleColor: colors.text,
                bodyColor: colors.text,
                footerColor: colors.text,
                borderColor: colors.border,
                borderWidth: 1,
                padding: 10,
                displayColors: true,
                callbacks: {
                  title: (tooltipItems: TooltipItem[]) => {
                    const index = tooltipItems[0]?.dataIndex ?? 0;
                    return index === 0 ? 'Saldo vigente' : 'Saldo en mora';
                  },
                  label: (context: TooltipContext) => money(Number(context.raw), currency),
                  footer: (tooltipItems: TooltipItem[]) => {
                    const index = tooltipItems[0]?.dataIndex ?? 0;
                    const value = index === 0 ? currentCents : overdueCents;
                    const share =
                      total > 0
                        ? ((value / total) * 100).toLocaleString('es-NI', { maximumFractionDigits: 1 })
                        : '0';
                    return `${share}% del total`;
                  },
                },
              },
            },
          },
        });

        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });

    return () => {
      cancelled = true;
      chartRef.current?.destroy();
      chartRef.current = null;
    };
    // isGold solo fuerza a releer los colores del tema.
  }, [currentCents, overdueCents, currency, isGold, total]);

  return (
    <div className="pie-canvas-wrap">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`Cartera: vigente ${money(currentCents, currency)}, en mora ${money(overdueCents, currency)}`}
      />
      {status === 'loading' && <span className="chart-status">Cargando…</span>}
      {status === 'error' && <span className="chart-status chart-status-error">Sin conexión</span>}
    </div>
  );
}
