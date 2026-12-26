import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred while rendering PyBuddy.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('PyBuddy ErrorBoundary caught an error:', error, info);
  }

  private handleResetAndReload = (): void => {
    try {
      localStorage.removeItem('pybuddy_mistake_history');
      localStorage.removeItem('pybuddy_practiced');
      localStorage.removeItem('pybuddy_resolved');
    } catch {
      // Ignore storage access errors
    }
    this.setState({ hasError: false, message: '' });
  };

  private handleRetry = (): void => {
    this.setState({ hasError: false, message: '' });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#EBF1F5] dark:bg-[#0A1420] text-[#0D2137] dark:text-[#E4EDF4] p-6 font-body">
          <div className="max-w-lg w-full rounded-[4px] border border-[#B8CBD9] dark:border-[#233B54] bg-[#FFFFFF] dark:bg-[#101F30] overflow-hidden">
            <div className="px-5 py-3 bg-[#9E2A3B] text-white">
              <h1 className="font-headline text-[20px] leading-[26px] font-semibold">
                Something went wrong
              </h1>
            </div>
            <div className="p-5 flex flex-col gap-4">
              <p className="text-[14px] leading-[20px] text-[#355169] dark:text-[#93AFC6]">
                PyBuddy hit an unexpected error and recovered safely. You can try again or clear saved local progress.
              </p>
              <div className="rounded-[3px] border border-[#1E3B5A] bg-[#0D2137] dark:bg-[#07101B] px-3 py-2 font-mono text-[12px] text-[#F4A5B0] break-words">
                {this.state.message}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={this.handleRetry}
                  className="px-4 py-2 rounded-[3px] bg-[#1C3D8C] hover:bg-[#125E5B] text-white text-[13px] font-medium cursor-pointer transition-colors"
                >
                  Try Again
                </button>
                <button
                  type="button"
                  onClick={this.handleResetAndReload}
                  className="px-4 py-2 rounded-[3px] border border-[#B8CBD9] dark:border-[#233B54] bg-[#EBF1F5] dark:bg-[#0C1826] text-[#0D2137] dark:text-[#E4EDF4] text-[13px] font-medium cursor-pointer hover:border-[#0E6F88] transition-colors"
                >
                  Reset Local Data
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
