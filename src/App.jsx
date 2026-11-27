import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  INITIAL_EVENTS,
  INITIAL_PRODUCTS,
} from './data/initialData';
import {
  analyzeOffer,
  createStoreProduct,
  generateHistory,
  recommend,
  recomputeProducts,
} from './engine/forecast';
import { sortByRisk } from './utils/format';
import { DecisionCentre } from './components/DecisionCentre';
import { Sidebar } from './components/Sidebar';
import { Toast } from './components/Toast';
import { TopBar } from './components/TopBar';
import { AdvisorView } from './views/AdvisorView';
import { CalendarView } from './views/CalendarView';
import { ForecastView } from './views/ForecastView';
import { HistoryView } from './views/HistoryView';
import { MarketView } from './views/MarketView';
import { OffersView } from './views/OffersView';
import { OrderView } from './views/OrderView';
import { OverviewView } from './views/OverviewView';
import { RiskView } from './views/RiskView';
import { SettingsView } from './views/SettingsView';
import { StockView } from './views/StockView';

const VIEWS_WITH_DC = new Set(['overview', 'stock', 'order', 'risk', 'forecast']);

function createInitialProducts() {
  const withHistory = generateHistory(INITIAL_PRODUCTS, INITIAL_EVENTS);
  return recomputeProducts(withHistory, INITIAL_EVENTS, DEFAULT_SETTINGS, true);
}

function nowStr() {
  return new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ' today';
}

export default function App() {
  const [events, setEvents] = useState(INITIAL_EVENTS);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [products, setProducts] = useState(createInitialProducts);
  const [decisions, setDecisions] = useState([]);
  const [offers, setOffers] = useState({});

  const [view, setView] = useState(() => window.location.hash === '#disaster-preparedness' ? 'disaster' : 'overview');
  const [selectedId, setSelectedId] = useState(() => {
    const initial = createInitialProducts();
    const pend = initial.filter((p) => p.r.qty > 0).sort(sortByRisk);
    return (pend[0] || [...initial].sort(sortByRisk)[0]).id;
  });
  const [selectedOfferProdId, setSelectedOfferProdId] = useState('choc');
  const [animKey, setAnimKey] = useState(1);

  const [chartProd, setChartProd] = useState('all');
  const [chartRange, setChartRange] = useState('mix');
  const [fcProd, setFcProd] = useState('milk');
  const [stockFilter, setStockFilter] = useState('all');
  const [stockSort, setStockSort] = useState('status');
  const [checkedIds, setCheckedIds] = useState(() => new Set());
  const [menuOpen, setMenuOpen] = useState(false);
  const [dcExpanded, setDcExpanded] = useState(false);

  const [toastMsg, setToastMsg] = useState('');
  const toastTimerRef = useRef(null);

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(''), 2800);
  }, []);

  const decidedTodayIds = useMemo(
    () => new Set(decisions.filter((d) => d.today).map((d) => d.id)),
    [decisions]
  );

  const pending = useMemo(
    () => products.filter((p) => p.r.qty > 0 && !decidedTodayIds.has(p.id)).sort(sortByRisk),
    [products, decidedTodayIds]
  );

  const offerCandidatesCount = useMemo(
    () => products.filter((p) => analyzeOffer(p).eligible).length,
    [products]
  );

  const selectedProduct = useMemo(() => {
    const found = products.find((p) => p.id === selectedId);
    if (found) return found;
    return pending[0] || [...products].sort(sortByRisk)[0];
  }, [products, selectedId, pending]);

  const selectProduct = useCallback((id, syncCharts = false) => {
    setSelectedId(id);
    setAnimKey((k) => k + 1);
    if (syncCharts) {
      setChartProd(id);
      setFcProd(id);
    }
  }, []);

  const handleNavigate = useCallback((nextView) => {
    setView(nextView);
    setMenuOpen(false);
    setDcExpanded(false);
    if (nextView === 'disaster' || window.location.hash === '#disaster-preparedness') {
      const url = new URL(window.location.href);
      url.hash = nextView === 'disaster' ? 'disaster-preparedness' : '';
      window.history.replaceState(null, '', url);
    }
    if (nextView !== 'disaster') window.scrollTo({ top: 0 });
    else document.getElementById('disaster-preparedness')?.scrollIntoView();
  }, []);

  const handleOpenOffer = useCallback(
    (productId) => {
      setSelectedOfferProdId(productId);
      setSelectedId(productId);
      setView('offers');
      setMenuOpen(false);
      window.scrollTo({ top: 0 });
    },
    []
  );

  const handlePickFromTableOrSearch = useCallback(
    (id) => {
      selectProduct(id, true);
      if (
        view === 'calendar' ||
        view === 'history' ||
        view === 'settings' ||
        view === 'offers' ||
        view === 'market'
      ) {
        setView('overview');
      }
      if (window.innerWidth <= 1060) {
        setTimeout(() => {
          const dc = document.querySelector('.dc');
          if (dc) dc.scrollIntoView({ behavior: 'smooth' });
        }, 0);
      }
    },
    [selectProduct, view]
  );

  const handleFilterExcess = useCallback(() => {
    setStockFilter('excess');
    if (view !== 'stock') {
      handleNavigate('stock');
    }
  }, [view, handleNavigate]);

  const handleSaveOffer = useCallback(
    (product, discountPct, label, marginPct) => {
      setOffers((prev) => ({
        ...prev,
        [product.id]: {
          discountPct,
          label,
          marginPct,
          createdAt: nowStr(),
        },
      }));
      showToast(`Offer active: ${discountPct}% off ${product.name}`);
    },
    [showToast]
  );

  const handleRemoveOffer = useCallback(
    (product) => {
      setOffers((prev) => {
        const next = { ...prev };
        delete next[product.id];
        return next;
      });
      showToast(`Offer ended for ${product.name}`);
    },
    [showToast]
  );

  const handleAddMarketProduct = useCallback(
    (marketItem, initialUnits) => {
      if (products.some((p) => p.id === marketItem.id)) return;
      const newProduct = createStoreProduct(marketItem, initialUnits, events, settings);
      setProducts((prev) => [...prev, newProduct]);
      showToast(`${marketItem.name} added to your store with ${initialUnits} ${marketItem.unit}`);
    },
    [products, events, settings, showToast]
  );

  const handleNavigateToStock = useCallback(
    (productId) => {
      selectProduct(productId, true);
      setStockFilter('all');
      handleNavigate('stock');
    },
    [selectProduct, handleNavigate]
  );

  const handleDecide = useCallback(
    (product, action, finalQty, reason = '') => {
      const nextProducts = products.map((p) => {
        if (p.id !== product.id) return p;
        const updated = { ...p, onOrder: finalQty ? p.onOrder + finalQty : p.onOrder };
        return { ...updated, r: recommend(updated, settings) };
      });

      const nextDecisions = [
        ...decisions,
        {
          id: product.id,
          action,
          final: finalQty,
          suggested: product.r.qty,
          reason,
          time: nowStr(),
          today: true,
          prevOnOrder: product.onOrder,
        },
      ];

      setProducts(nextProducts);
      setDecisions(nextDecisions);
      setCheckedIds((prev) => {
        const next = new Set(prev);
        next.delete(product.id);
        return next;
      });

      showToast(
        action === 'Rejected'
          ? `Order rejected: ${product.name}`
          : `Order approved: ${finalQty} ${product.unit} of ${product.name}`
      );

      const nextDecidedSet = new Set(nextDecisions.filter((d) => d.today).map((d) => d.id));
      const nextPending = nextProducts
        .filter((p) => p.r.qty > 0 && !nextDecidedSet.has(p.id))
        .sort(sortByRisk);
      if (nextPending[0]) {
        selectProduct(nextPending[0].id);
      }
    },
    [products, decisions, settings, showToast, selectProduct]
  );

  const handleUndo = useCallback(
    (productId) => {
      const idx = decisions.findIndex((d) => d.id === productId && d.today);
      if (idx < 0) return;
      const d = decisions[idx];
      const nextDecisions = decisions.filter((_, i) => i !== idx);
      let targetName = '';

      const nextProducts = products.map((p) => {
        if (p.id !== productId) return p;
        targetName = p.name;
        const restored = { ...p, onOrder: d.prevOnOrder };
        return { ...restored, r: recommend(restored, settings) };
      });

      setDecisions(nextDecisions);
      setProducts(nextProducts);
      selectProduct(productId);
      showToast(`Decision undone: ${targetName}`);
    },
    [decisions, products, settings, selectProduct, showToast]
  );

  const handleToggleCheck = useCallback((id, checked) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const handleToggleCheckAll = useCallback(
    (checked) => {
      setCheckedIds((prev) => {
        const next = new Set(prev);
        pending.forEach((p) => (checked ? next.add(p.id) : next.delete(p.id)));
        return next;
      });
    },
    [pending]
  );

  const handleBulkApprove = useCallback(() => {
    const selectedPending = pending.filter((p) => checkedIds.has(p.id));
    if (!selectedPending.length) return;

    const selectedMap = new Map(selectedPending.map((p) => [p.id, p]));
    const time = nowStr();

    const addedDecisions = selectedPending.map((p) => ({
      id: p.id,
      action: 'Approved',
      final: p.r.qty,
      suggested: p.r.qty,
      time,
      today: true,
      prevOnOrder: p.onOrder,
    }));

    const nextDecisions = [...decisions, ...addedDecisions];
    const nextProducts = products.map((p) => {
      const target = selectedMap.get(p.id);
      if (!target) return p;
      const updated = { ...p, onOrder: p.onOrder + target.r.qty };
      return { ...updated, r: recommend(updated, settings) };
    });

    setDecisions(nextDecisions);
    setProducts(nextProducts);
    setCheckedIds(new Set());

    const nextDecidedSet = new Set(nextDecisions.filter((d) => d.today).map((d) => d.id));
    const nextPending = nextProducts
      .filter((p) => p.r.qty > 0 && !nextDecidedSet.has(p.id))
      .sort(sortByRisk);
    if (nextPending[0]) {
      selectProduct(nextPending[0].id);
    }

    showToast(
      `${selectedPending.length} order${selectedPending.length > 1 ? 's' : ''} approved`
    );
  }, [pending, checkedIds, decisions, products, settings, selectProduct, showToast]);

  const handleAddEvent = useCallback(
    (newEvent) => {
      const nextEvents = [...events, newEvent];
      setEvents(nextEvents);
      setProducts((prev) => recomputeProducts(prev, nextEvents, settings, true));
      showToast(`${newEvent.name} added. Forecasts updated.`);
    },
    [events, settings, showToast]
  );

  const handleDeleteEvent = useCallback(
    (eventId) => {
      const nextEvents = events.filter((e) => e.id !== eventId);
      setEvents(nextEvents);
      setProducts((prev) => recomputeProducts(prev, nextEvents, settings, true));
      showToast('Event removed. Forecasts updated.');
    },
    [events, settings, showToast]
  );

  const handleUpdateService = useCallback(
    (service) => {
      const nextSettings = { ...settings, service };
      setSettings(nextSettings);
      setProducts((prev) => recomputeProducts(prev, events, nextSettings, false));
      showToast('Safety level updated. Recommendations recalculated.');
    },
    [settings, events, showToast]
  );

  const handleUpdateReview = useCallback(
    (review) => {
      const nextSettings = { ...settings, review };
      setSettings(nextSettings);
      setProducts((prev) => recomputeProducts(prev, events, nextSettings, false));
      showToast('Ordering rhythm updated. Recommendations recalculated.');
    },
    [settings, events, showToast]
  );

  const handleUpdateExcess = useCallback(
    (excess) => {
      const nextSettings = { ...settings, excess };
      setSettings(nextSettings);
      setProducts((prev) => recomputeProducts(prev, events, nextSettings, false));
    },
    [settings, events]
  );

  const handleUpdateLead = useCallback(
    (id, lead) => {
      let targetName = '';
      setProducts((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p;
          targetName = p.name;
          const updated = { ...p, lead };
          return { ...updated, r: recommend(updated, settings) };
        })
      );
      if (targetName) {
        showToast(`Delivery time for ${targetName} set to ${lead} days`);
      }
    },
    [settings, showToast]
  );

  const handleUpdatePack = useCallback(
    (id, pack) => {
      setProducts((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p;
          const updated = { ...p, pack };
          return { ...updated, r: recommend(updated, settings) };
        })
      );
    },
    [settings]
  );

  const renderMainView = () => {
    switch (view) {
      case 'overview':
        return (
          <OverviewView
            products={products}
            events={events}
            pending={pending}
            decisions={decisions}
            offers={offers}
            settings={settings}
            selectedId={selectedProduct?.id}
            chartProd={chartProd}
            chartRange={chartRange}
            onChangeChartProd={(val) => {
              setChartProd(val);
              if (val !== 'all') selectProduct(val);
            }}
            onChangeChartRange={setChartRange}
            onPick={handlePickFromTableOrSearch}
            onOpenOffer={handleOpenOffer}
            onNavigate={handleNavigate}
            onFilterExcess={handleFilterExcess}
          />
        );
      case 'stock':
        return (
          <StockView
            products={products}
            pending={pending}
            decisions={decisions}
            offers={offers}
            settings={settings}
            selectedId={selectedProduct?.id}
            stockFilter={stockFilter}
            stockSort={stockSort}
            onChangeFilter={setStockFilter}
            onChangeSort={setStockSort}
            onPick={handlePickFromTableOrSearch}
            onOpenOffer={handleOpenOffer}
            onNavigate={handleNavigate}
            onFilterExcess={handleFilterExcess}
          />
        );
      case 'order':
        return (
          <OrderView
            products={products}
            pending={pending}
            decisions={decisions}
            offers={offers}
            settings={settings}
            selectedId={selectedProduct?.id}
            checkedIds={checkedIds}
            onToggleCheck={handleToggleCheck}
            onToggleCheckAll={handleToggleCheckAll}
            onBulkApprove={handleBulkApprove}
            onPick={handlePickFromTableOrSearch}
            onOpenOffer={handleOpenOffer}
          />
        );
      case 'risk':
        return <RiskView products={products} onPick={handlePickFromTableOrSearch} />;
      case 'offers':
        return (
          <OffersView
            products={products}
            offers={offers}
            selectedOfferProdId={selectedOfferProdId}
            onSelectOfferProd={setSelectedOfferProdId}
            onSaveOffer={handleSaveOffer}
            onRemoveOffer={handleRemoveOffer}
          />
        );
      case 'market':
        return (
          <MarketView
            products={products}
            onAddMarketProduct={handleAddMarketProduct}
            onNavigateToStock={handleNavigateToStock}
          />
        );
      case 'advisor':
      case 'disaster':
        return <AdvisorView showDisaster={view === 'disaster'} onOpenDisaster={() => handleNavigate('disaster')} />;
      case 'forecast':
        return (
          <ForecastView
            products={products}
            events={events}
            fcProd={fcProd}
            onChangeFcProd={(val) => {
              setFcProd(val);
              selectProduct(val);
            }}
          />
        );
      case 'calendar':
        return (
          <CalendarView
            events={events}
            products={products}
            onAddEvent={handleAddEvent}
            onDeleteEvent={handleDeleteEvent}
          />
        );
      case 'history':
        return (
          <HistoryView
            decisions={decisions}
            products={products}
            onPick={handlePickFromTableOrSearch}
            onNavigate={handleNavigate}
          />
        );
      case 'settings':
        return (
          <SettingsView
            settings={settings}
            products={products}
            onUpdateService={handleUpdateService}
            onUpdateReview={handleUpdateReview}
            onUpdateExcess={handleUpdateExcess}
            onUpdateLead={handleUpdateLead}
            onUpdatePack={handleUpdatePack}
          />
        );
      default:
        return null;
    }
  };

  const hasDC = VIEWS_WITH_DC.has(view);

  return (
    <>
      <div className="app">
        <Sidebar
          view={view}
          pendingCount={pending.length}
          offerCount={offerCandidatesCount}
          isOpen={menuOpen}
          onNavigate={handleNavigate}
          onClose={() => setMenuOpen(false)}
        />

        <div className="main">
          {(view === 'advisor' || view === 'disaster') ? (
            <header className="top advisor-nav">
              <button className="menu-btn" type="button" aria-label="Open menu" onClick={() => setMenuOpen(true)}>☰</button>
            </header>
          ) : <TopBar
            products={products}
            pendingCount={pending.length}
            onPickProduct={handlePickFromTableOrSearch}
            onOpenMenu={() => setMenuOpen(true)}
          />}

          <div id="view">
            {hasDC ? (
              <div className={`grid${dcExpanded ? ' is-dc-expanded' : ''}`}>
                {renderMainView()}
                <DecisionCentre
                  product={selectedProduct}
                  pending={pending}
                  decisions={decisions}
                  events={events}
                  offers={offers}
                  animKey={animKey}
                  isExpanded={dcExpanded}
                  onToggleExpand={() => setDcExpanded((prev) => !prev)}
                  onSelect={(id) => selectProduct(id)}
                  onDecide={handleDecide}
                  onUndo={handleUndo}
                  onOpenOffer={handleOpenOffer}
                  onToast={showToast}
                />
              </div>
            ) : (
              renderMainView()
            )}
          </div>
        </div>
      </div>

      <Toast message={toastMsg} />
    </>
  );
}
