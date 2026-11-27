import React from 'react';
import { sortByRisk } from '../utils/format';
import { ActionTable } from '../components/ActionTable';
import { EventStrip } from '../components/EventStrip';
import { KpiRow } from '../components/KpiRow';
import { MonthCalendar } from '../components/MonthCalendar';
import { RunwayList } from '../components/RunwayList';
import { SalesBarChart } from '../components/SalesBarChart';

export function OverviewView({
  products,
  events,
  pending,
  decisions,
  offers,
  settings,
  selectedId,
  chartProd,
  chartRange,
  onChangeChartProd,
  onChangeChartRange,
  onPick,
  onOpenOffer,
  onNavigate,
  onFilterExcess,
}) {
  const act = [...products]
    .filter((p) => p.r.status !== 'healthy')
    .sort(sortByRisk)
    .slice(0, 5);
  const risk = [...products].sort((a, b) => a.r.cover - b.r.cover).slice(0, 6);

  return (
    <div className="col">
      <KpiRow
        products={products}
        pending={pending}
        settings={settings}
        onNavigate={onNavigate}
        onFilterExcess={onFilterExcess}
      />

      <SalesBarChart
        products={products}
        events={events}
        chartProd={chartProd}
        chartRange={chartRange}
        onChangeProd={onChangeChartProd}
        onChangeRange={onChangeChartRange}
      />

      <section className="panel">
        <div className="panel-head">
          <h2>Items needing action</h2>
          <div className="end">
            <button className="link" type="button" onClick={() => onNavigate('order')}>
              See all orders
            </button>
          </div>
        </div>
        <ActionTable
          list={act}
          selectedId={selectedId}
          decisions={decisions}
          offers={offers}
          onPick={onPick}
          onOpenOffer={onOpenOffer}
        />
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>How long will stock last?</h2>
          <div className="end">
            <button className="link" type="button" onClick={() => onNavigate('risk')}>
              See every product
            </button>
          </div>
        </div>
        <RunwayList list={risk} onPick={onPick} />
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Coming up</h2>
          <span className="sub">Events the forecast already accounts for.</span>
          <div className="end">
            <button className="link" type="button" onClick={() => onNavigate('calendar')}>
              Open calendar
            </button>
          </div>
        </div>
        <EventStrip events={events} products={products} />
      </section>

      <MonthCalendar
        compact
        events={events}
        products={products}
        onOpen={() => onNavigate('calendar')}
      />
    </div>
  );
}
