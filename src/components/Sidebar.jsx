import React from 'react';
import { Icon } from './Icon';

const NAV_GROUPS = [
  {
    title: 'Storefront',
    items: [
      { id: 'overview', label: 'Overview', icon: 'grid' },
      { id: 'stock', label: 'My stock', icon: 'box' },
      { id: 'order', label: 'What to order', icon: 'cart', countKey: 'pending' },
      { id: 'risk', label: 'Run-out risk', icon: 'alert' },
    ],
  },
  {
    title: 'Merchandising',
    items: [
      { id: 'offers', label: 'Offers & margins', icon: 'tag', countKey: 'offers' },
      { id: 'market', label: 'New products', icon: 'storePlus' },
    ],
  },
  {
    title: 'Planning & AI',
    items: [
      { id: 'advisor', label: 'ReStockly advisor', icon: 'spark' },
      { id: 'disaster', label: 'Disaster preparedness', icon: 'cloudAlert' },
      { id: 'forecast', label: 'Demand forecast', icon: 'chart' },
      { id: 'calendar', label: 'Calendar', icon: 'cal' },
      { id: 'history', label: 'Decisions & history', icon: 'shield' },
    ],
  },
  {
    sep: true,
    items: [{ id: 'settings', label: 'Settings', icon: 'gear' }],
  },
];

export function Sidebar({ view, pendingCount, offerCount, isOpen, onNavigate, onClose }) {
  const counts = { pending: pendingCount, offers: offerCount };

  return (
    <>
      <aside className={`side${isOpen ? ' open' : ''}`} id="side" aria-label="Main navigation">
        <div className="brand">
          <svg width="44" height="40" viewBox="0 0 44 40" aria-hidden="true">
            <path d="M5 14h34v22a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z" fill="#B9DB90" />
            <path
              d="M2 8l4-6h32l4 6v4a5 5 0 0 1-10 0 5 5 0 0 1-10 0 5 5 0 0 1-10 0 5 5 0 0 1-10 0z"
              fill="#7DB04C"
            />
            <path d="M12 8v4M22 8v4M32 8v4" stroke="#F1F7E8" strokeWidth="2" />
            <rect x="11" y="22" width="9" height="16" rx="1.5" fill="#F1F7E8" />
            <rect x="24" y="22" width="10" height="8" rx="1.5" fill="#F1F7E8" />
          </svg>
          <div>
            <b>ReStockly</b>
            <span>Smart stock assistant</span>
          </div>
        </div>

        <nav className="nav" id="nav">
          {NAV_GROUPS.map((group, idx) => (
            <React.Fragment key={group.title || `group-${idx}`}>
              {group.sep ? (
                <hr />
              ) : (
                <div className="nav-group">{group.title}</div>
              )}
              {group.items.map((item) => {
                const badgeVal = item.countKey ? counts[item.countKey] : 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={view === item.id ? 'page' : undefined}
                    onClick={() => onNavigate(item.id)}
                  >
                    <Icon name={item.icon} />
                    {item.label}
                    {badgeVal > 0 && <span className="count">{badgeVal}</span>}
                  </button>
                );
              })}
            </React.Fragment>
          ))}
        </nav>

        <div className="side-foot">
          <svg className="shop" viewBox="0 0 160 100" aria-hidden="true">
            <ellipse cx="80" cy="95" rx="72" ry="4" fill="#E3E8D7" />
            <rect x="38" y="44" width="84" height="50" rx="3" fill="#FBF0D2" />
            <path d="M32 30h96l6 16H26z" fill="#fff" />
            <path
              d="M32 30h12l-4 16H26zM56 30h12l-2 16H52zM80 30h12l2 16H80zM104 30h12l6 16h-14z"
              fill="#B9DB90"
            />
            <path
              d="M26 46h108v4a6 6 0 0 1-12 0 6 6 0 0 1-12 0 6 6 0 0 1-12 0 6 6 0 0 1-12 0 6 6 0 0 1-12 0 6 6 0 0 1-12 0 6 6 0 0 1-12 0 6 6 0 0 1-12 0 6 6 0 0 1-12 0z"
              fill="#7DB04C"
            />
            <rect
              x="46"
              y="60"
              width="32"
              height="20"
              rx="2"
              fill="#C7E6E4"
              stroke="#C9A77A"
              strokeWidth="2"
            />
            <rect x="90" y="58" width="20" height="36" rx="2" fill="#D9A67A" />
            <circle cx="105" cy="77" r="1.6" fill="#8A6215" />
            <path
              d="M20 94c0-8 2-14 6-18M26 76c-6-2-9-7-8-12 5 1 8 5 8 12zM26 82c4-5 9-6 12-4-2 5-7 6-12 4z"
              stroke="#629439"
              strokeWidth="2"
              fill="#B9DB90"
            />
            <rect x="16" y="88" width="16" height="7" rx="2" fill="#D9A67A" />
            <path
              d="M140 94c0-8-2-14-6-18M134 76c6-2 9-7 8-12-5 1-8 5-8 12zM134 82c-4-5-9-6-12-4 2 5 7 6 12 4z"
              stroke="#629439"
              strokeWidth="2"
              fill="#B9DB90"
            />
            <rect x="128" y="88" width="16" height="7" rx="2" fill="#D9A67A" />
          </svg>
          <div className="motto">
            <svg
              width="34"
              height="34"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#46742A"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z" />
              <path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z" />
              <path d="M12 5v13" />
            </svg>
            <b>ReStockly suggests. You decide.</b>
          </div>
        </div>
      </aside>
      <div className={`scrim${isOpen ? ' open' : ''}`} id="scrim" onClick={onClose} />
    </>
  );
}
