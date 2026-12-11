import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import "./styles.css";
import App from "./App";
import { AuthProvider } from "./context/AuthContext";

// Prevent accidental pinch zoom & Ctrl + Wheel zoom across the entire app
if (typeof window !== 'undefined') {
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gestureend', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('wheel', (e) => {
    if (e.ctrlKey) {
      e.preventDefault();
    }
    if (document.activeElement && document.activeElement.tagName === 'INPUT' && document.activeElement.type === 'number') {
      document.activeElement.blur();
    }
  }, { passive: false });

  // Auto-scroll focused inputs into view above virtual keyboard on tablets & phone screens only
  const scrollFocusedInputIntoView = (el) => {
    // Desktop devices with mouse/keyboard must NEVER have their viewport shifted
    const isTouchDevice = typeof window !== 'undefined' && 
      (window.matchMedia('(hover: none) and (pointer: coarse)').matches || 'ontouchstart' in window);
    
    if (!isTouchDevice) {
      return;
    }

    if (
      el &&
      (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
    ) {
      setTimeout(() => {
        try {
          el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        } catch (_) {
          el.scrollIntoView(false);
        }
      }, 300);
    }
  };

  document.addEventListener('focusin', (e) => scrollFocusedInputIntoView(e.target), true);

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      scrollFocusedInputIntoView(document.activeElement);
    });
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('Service worker registration failed:', err);
      });
    });
  }
}

const rootElement = document.getElementById("root");
const root = createRoot(rootElement);

root.render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
);
