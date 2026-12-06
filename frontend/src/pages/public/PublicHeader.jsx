import React from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';

export const publicApi = axios.create({
  baseURL: 'http://localhost:3001/api',
});

export function formatDateTime(value) {
  if (!value) return 'Pending';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Pending';
  return date.toLocaleString();
}

export default function PublicHeader({ children }) {
  return (
    <div className="min-h-screen bg-light text-navy flex flex-col">
      <header className="bg-navy text-white shadow-md">
        <div className="max-w-4xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <Link to="/verify" className="flex items-center gap-2.5">
            <ShieldCheckIcon className="h-8 w-8 text-mint shrink-0" />
            <div>
              <span className="text-xl font-bold tracking-tight">TradeChain</span>
              <span className="block text-xs text-gray-300">Public Medicine Verification</span>
            </div>
          </Link>
          <nav className="flex items-center gap-4 text-sm font-medium">
            <Link to="/verify" className="text-gray-200 hover:text-mint transition-colors">
              Verify Order
            </Link>
            <Link
              to="/"
              className="px-3 py-1.5 rounded-md bg-teal text-white hover:bg-opacity-90 transition-colors"
            >
              Partner Login
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 py-6 sm:py-8">
        {children}
      </main>

      <footer className="border-t border-gray-200 bg-white py-4 text-center text-xs text-gray-500 px-4">
        TradeChain Supply Chain Verification — No login or wallet required.
      </footer>
    </div>
  );
}
