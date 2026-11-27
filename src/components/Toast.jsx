import React from 'react';
import { Icon } from './Icon';

export function Toast({ message }) {
  return (
    <div id="toastHost" aria-live="polite">
      {message ? (
        <div className="toast">
          <Icon name="check" size={18} sw={2.4} />
          {message}
        </div>
      ) : null}
    </div>
  );
}
