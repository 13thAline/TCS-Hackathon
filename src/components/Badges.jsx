import React from 'react';
import { STATUS } from '../utils/format';

export function StatusBadge({ status }) {
  return <span className={`badge s-${status}`}>{STATUS[status].label}</span>;
}

export function ProductCell({ product }) {
  return (
    <div className="prod">
      <span className="emo" aria-hidden="true">
        {product.emo}
      </span>
      <span>
        {product.name}
        <small>
          {product.cat} · {product.unit}
        </small>
      </span>
    </div>
  );
}
