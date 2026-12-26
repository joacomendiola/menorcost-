import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import './acceso.css';

interface AccesoShellProps {
  children: ReactNode;
  amplio?: boolean;
}

export function AccesoShell({ children, amplio = false }: AccesoShellProps) {
  return (
    <div className="acceso-page">
      <header className="acceso-header">
        <div className="acceso-header__inner">
          <Link to="/" className="acceso-header__brand" aria-label="Ir al inicio de Menorcost">
            <img src="/menorcost-header-logo.png" alt="Menorcost" />
          </Link>
        </div>
      </header>

      <main className={`acceso-main${amplio ? ' acceso-main--amplio' : ''}`}>
        <section className="acceso-card">
          <img
            className="acceso-card__logo"
            src="/menorcost-auth-logo.png"
            alt="Menorcost"
          />
          {children}
        </section>
      </main>
    </div>
  );
}
