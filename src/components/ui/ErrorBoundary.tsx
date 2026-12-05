import React from 'react';
import appLogo from '../../assets/app-logo.jpg';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error('[App ErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-6 text-center font-body">
          <div className="bg-white rounded-3xl p-6 shadow-xl border border-gray-200 max-w-sm w-full space-y-4">
            <div className="w-16 h-16 rounded-2xl overflow-hidden mx-auto">
              <img src={appLogo} alt="Digital Labour Naka" className="w-full h-full object-cover" />
            </div>
            <h2 className="font-heading text-xl font-extrabold text-primary">
              Digital Labour Naka
            </h2>
            <p className="text-xs text-gray-600 font-semibold">
              નાની ટેકનિકલ ખામી આવી છે. તમારો તમામ ડેટા સુરક્ષિત છે.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-3 px-4 rounded-2xl bg-primary text-white font-bold text-sm"
            >
              એપ ફરી શરૂ કરો (Reload App)
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
