import { useEffect, useRef, useState } from 'react';
import {
  chartPalette,
  loadChartJs,
  type ClickElement,
  type ChartInstance,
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
}

function monthShort(month: string): string {
  return new Date(`${month}-01T12:00:00Z`).toLocaleDateString('es-NI', { month: 'short' });
}

function monthLong(month: string): string {
  const label = new Date(`${month}-01T12:00:00Z`).toLocaleDateString('es-NI', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function compactMoney(value: number, currency: Currency): string {
  return moneyCompact(value, currency).replace(/\.00(?=\s|$)/, '');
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

        chartRef.current = new Chart(canvasRef.current, {
          type: 'bar',
          data: {
            labels: items.map((item) => monthShort(item.month)),
            datasets: [
              {
                label: 'Colocado',
                data: items.map((item) => item.disbursedCents),
                backgroundColor: colors.muted,
                borderRadius: 4,
                maxBarThickness: 18,
              },
              {
                label: 'Cobrado',
                data: items.map((item) => item.collectedCents),
                backgroundColor: colors.accent,
                borderRadius: 4,
                maxBarThickness: 18,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 400 },
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: { display: false },
              tooltip: {
                backgroundColor: colors.surface,
                titleColor: colors.text,
                bodyColor: colors.text,
                borderColor: colors.border,
                borderWidth: 1,
                padding: 10,
                displayColors: true,
                callbacks: {
                  title: (tooltipItems: TooltipItem[]) =>
                    monthLong(items[tooltipItems[0]?.dataIndex ?? 0]?.month ?? ''),
                  label: (context: TooltipContext) =>
                    `${context.dataset.label ?? ''}: ${money(Number(context.raw), currency)}`,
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

        chartRef.current = new Chart(canvasRef.current, {
          type: 'pie',
          data: {
            labels: ['Saldo vigente', 'Saldo en mora'],
            datasets: [
              {
                data: [currentCents, overdueCents],
                backgroundColor: [colors.accent, colors.danger],
                borderColor: colors.surface,
                borderWidth: 2,
                hoverOffset: 6,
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
                borderColor: colors.border,
                borderWidth: 1,
                padding: 10,
                callbacks: {
                  label: (context: TooltipContext) => {
                    const value = Number(context.raw);
                    const share =
                      total > 0
                        ? ((value / total) * 100).toLocaleString('es-NI', { maximumFractionDigits: 1 })
                        : '0';
                    return `${context.label ?? ''}: ${money(value, currency)} (${share}%)`;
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
