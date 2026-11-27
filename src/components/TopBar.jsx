import React, { useEffect, useRef, useState } from 'react';
import { TODAY } from '../data/initialData';
import { fmtCover, fmtD, sortByRisk } from '../utils/format';
import { StatusBadge } from './Badges';

export function TopBar({ products, pendingCount, onPickProduct, onOpenMenu }) {
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);

  const searchRef = useRef(null);
  const bellRef = useRef(null);

  useEffect(() => {
    function handleOutsideClick(e) {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setSearchOpen(false);
      }
      if (bellRef.current && !bellRef.current.contains(e.target)) {
        setBellOpen(false);
      }
    }
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, []);

  const hr = new Date().getHours();
  const greet =
    (hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening') + ', Sunita';

  const urgentItems = [...products]
    .filter((p) => p.r.status === 'urgent')
    .sort(sortByRisk);
  const urgentCount = urgentItems.length;

  const trimmed = query.trim().toLowerCase();
  const hits = trimmed
    ? products.filter((p) => (p.name + ' ' + p.cat).toLowerCase().includes(trimmed))
    : [];

  const handleSelectProduct = (id) => {
    onPickProduct(id);
    setQuery('');
    setSearchOpen(false);
    setBellOpen(false);
  };

  return (
    <header className="top">
      <button className="menu-btn" type="button" aria-label="Open menu" onClick={onOpenMenu}>
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>

      <div className="grow">
        <h1 id="greet">{greet}</h1>
        <p id="subgreet">
          {fmtD(TODAY, { weekday: 'long', day: 'numeric', month: 'long' })} ·{' '}
          {pendingCount
            ? `${pendingCount} order${pendingCount > 1 ? 's' : ''} to review`
            : 'No orders waiting'}
          {urgentCount
            ? `, ${urgentCount} item${urgentCount > 1 ? 's' : ''} running out`
            : ''}
          .
        </p>
      </div>

      <div className="search" ref={searchRef}>
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <label className="sr" htmlFor="q">
          Search products
        </label>
        <input
          id="q"
          type="search"
          placeholder="Search products…"
          autoComplete="off"
          value={query}
          onChange={(e) => {
            const val = e.target.value;
            setQuery(val);
            setSearchOpen(Boolean(val.trim()));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && hits.length) {
              handleSelectProduct(hits[0].id);
            } else if (e.key === 'Escape') {
              setSearchOpen(false);
            }
          }}
        />
        {searchOpen && trimmed && (
          <div className="pop" id="qpop">
            {hits.length ? (
              hits.map((p) => (
                <button key={p.id} type="button" onClick={() => handleSelectProduct(p.id)}>
                  <span className="emo" aria-hidden="true">
                    {p.emo}
                  </span>
                  <span style={{ flex: 1 }}>
                    {p.name}
                    <br />
                    <span className="note">
                      {p.stock} in stock · lasts {fmtCover(p.r.cover)}
                    </span>
                  </span>
                  <StatusBadge status={p.r.status} />
                </button>
              ))
            ) : (
              <div className="empty">
                No product matches “{query}”. Try a category like dairy or snacks.
              </div>
            )}
          </div>
        )}
      </div>

      <div style={{ position: 'relative' }} ref={bellRef}>
        <button
          className="icon-btn"
          id="bell"
          type="button"
          aria-label="Alerts"
          onClick={(e) => {
            e.stopPropagation();
            setBellOpen((prev) => !prev);
          }}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
            <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
          </svg>
          {urgentCount > 0 && <span className="dot">{urgentCount}</span>}
        </button>

        {bellOpen && (
          <div className="pop notif" id="bellPop">
            <h3>Running out soon</h3>
            {urgentItems.length ? (
              urgentItems.map((p) => (
                <button key={p.id} type="button" onClick={() => handleSelectProduct(p.id)}>
                  <span className="emo" aria-hidden="true">
                    {p.emo}
                  </span>
                  <span>
                    {p.name}
                    <br />
                    <span className="note">
                      Empty by {p.r.runout ? fmtD(p.r.runout) : '–'} · delivery takes {p.lead}{' '}
                      days
                    </span>
                  </span>
                </button>
              ))
            ) : (
              <div className="empty">
                Nothing urgent. Every shelf lasts beyond its delivery time.
              </div>
            )}
          </div>
        )}
      </div>

      <div className="avatar" title="Signed in as the store owner">
        SK
      </div>
    </header>
  );
}
