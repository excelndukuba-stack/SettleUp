import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';

export default function InstallAppButton({ className = '' }) {
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [hint, setHint] = useState('');
  const [isIos, setIsIos] = useState(false);

  useEffect(() => {
    const isStandalone = window.matchMedia?.('(display-mode: standalone)')?.matches === true
      || window.navigator.standalone === true;
    setIsInstalled(isStandalone);
    setIsIos(
      /iPad|iPhone|iPod/i.test(window.navigator.userAgent)
      || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1),
    );

    function handleInstallPrompt(event) {
      event.preventDefault();
      setInstallPrompt(event);
    }

    function handleInstalled() {
      setIsInstalled(true);
      setInstallPrompt(null);
    }

    window.addEventListener('beforeinstallprompt', handleInstallPrompt);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  async function handleInstall() {
    setHint('');
    if (!installPrompt) {
      setHint(isIos
        ? 'To install, open Share and choose Add to Home Screen.'
        : 'To install, open your browser menu and choose Install app or Add to Home Screen.');
      return;
    }

    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setHint(choice.outcome === 'accepted' ? 'SettleUp is installing.' : 'Installation was cancelled.');
    } catch (error) {
      console.error('Could not open the app install prompt.', error);
      setHint('Could not start installation. Use your browser menu to install SettleUp.');
    } finally {
      setInstallPrompt(null);
    }
  }

  if (isInstalled) return null;

  return (
    <div className={`install-app-control ${className}`.trim()}>
      <button
        className="install-app-button"
        type="button"
        aria-label="Install SettleUp app"
        aria-describedby={hint ? 'install-app-hint' : undefined}
        onClick={handleInstall}
      >
        <Download size={15} />
        <span>Install app</span>
      </button>
      {hint && <small className="install-app-hint" id="install-app-hint" role="status">{hint}</small>}
    </div>
  );
}
