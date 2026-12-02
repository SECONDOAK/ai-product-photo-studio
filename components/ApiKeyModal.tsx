
import React, { useState, useEffect } from 'react';
import { XCircleIcon } from './IconComponents';
import { sendMagicLink } from '../services/auth';

type ActiveTab = 'apiKey' | 'login';
type LinkState = 'idle' | 'sending' | 'sent' | 'error';

interface ApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (apiKey: string) => void;
  trialOver?: boolean;
}

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({
  isOpen,
  onClose,
  onSave,
  trialOver = false
}) => {
  const [activeTab, setActiveTab] = useState<ActiveTab>('apiKey');
  const [apiKey, setApiKey] = useState('');
  const [email, setEmail] = useState('');
  const [linkState, setLinkState] = useState<LinkState>('idle');

  useEffect(() => {
    if (isOpen) {
      const savedKey = localStorage.getItem('gemini-api-key') || '';
      setApiKey(savedKey);
      setLinkState('idle');
      setActiveTab('apiKey');
    }
  }, [isOpen]);

  useEffect(() => {
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const handleSave = () => {
    onSave(apiKey);
  };

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  // Accounts can't be created here, so an unknown email gets the same answer
  // as a known one: nothing reveals who has access.
  const handleSendLink = async () => {
    if (!emailOk || linkState === 'sending') return;
    setLinkState('sending');
    try {
      await sendMagicLink(email);
      setLinkState('sent');
    } catch (e) {
      const message = String((e as Error)?.message ?? '');
      setLinkState(/signup|not allowed|not found|user/i.test(message) ? 'sent' : 'error');
    }
  };

  const TabButton: React.FC<{ tabId: ActiveTab; children: React.ReactNode }> = ({ tabId, children }) => (
    <button
      onClick={() => setActiveTab(tabId)}
      className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors focus:outline-none ${
        activeTab === tabId
          ? 'border-white text-white bg-white/5'
          : 'border-transparent text-gray-400 hover:text-white hover:bg-white/5'
      }`}
    >
      {children}
    </button>
  );

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/90 backdrop-blur-sm flex items-center justify-center z-50 p-4"
      aria-labelledby="modal-title"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="bg-[#18181b] border border-gray-700 rounded-xl shadow-2xl w-full max-w-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with Tabs and Close Button */}
        <div className="flex items-center justify-between border-b border-gray-700 bg-black/20 pr-4">
            <div className="flex">
                <TabButton tabId="apiKey">Your API Key</TabButton>
                <TabButton tabId="login">Log In</TabButton>
            </div>
            <button
                onClick={onClose}
                className="text-gray-500 hover:text-white transition-colors p-1"
                aria-label="Close"
            >
                <XCircleIcon className="w-6 h-6" />
            </button>
        </div>

        <div className="p-6">
          {activeTab === 'apiKey' && (
            <div>
              <h2 id="modal-title" className="text-xl font-bold text-white mb-2">
                Enter Your Google AI API Key
              </h2>
              <p className="text-gray-400 text-sm mb-6 leading-relaxed">
                {trialOver
                  ? "Your free generations are used up. To continue, provide your own Gemini API key or log in."
                  : "Your key is stored only in your browser and is never sent to our servers. With your own key you also get access to 4K resolution."
                }
              </p>

              <div className="mb-6">
                 <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="Enter your API key here"
                    className="w-full p-3 bg-black/50 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:ring-1 focus:ring-white focus:border-white transition outline-none"
                    aria-label="API Key Input"
                    onKeyDown={(e) => e.key === 'Enter' && handleSave()}
                />
                 <a
                    href="https://aistudio.google.com/app/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-gray-500 hover:text-white underline mt-2 inline-block transition-colors"
                >
                    Get your API key from Google AI Studio &rarr;
                </a>
              </div>

              <div className="flex justify-end">
                <button
                  onClick={handleSave}
                  disabled={!apiKey.trim()}
                  className="px-6 py-2.5 text-sm font-bold text-black bg-white rounded-lg hover:bg-gray-200 disabled:bg-gray-700 disabled:text-gray-500 disabled:cursor-not-allowed transition-all active:scale-[0.98]"
                >
                  Save Key
                </button>
              </div>
            </div>
          )}

          {activeTab === 'login' && (
             <div>
                <h2 id="modal-title" className="text-xl font-bold text-white mb-2">
                    Log In
                </h2>
                {linkState === 'sent' ? (
                  <div className="text-sm text-gray-300 leading-relaxed">
                    <p>If <span className="text-white font-medium">{email.trim()}</span> has access, a sign-in link is on its way. Open it on this device.</p>
                    <button
                      onClick={() => setLinkState('idle')}
                      className="mt-4 text-xs text-gray-500 hover:text-white underline transition-colors"
                    >
                      Use another email
                    </button>
                  </div>
                ) : (
                  <>
                    <p className="text-gray-400 text-sm mb-6 leading-relaxed">
                        We'll email you a link that signs you in. No password needed.
                    </p>
                    <input
                        type="email"
                        value={email}
                        onChange={(e) => {
                            setEmail(e.target.value);
                            if (linkState === 'error') setLinkState('idle');
                        }}
                        placeholder="you@example.com"
                        autoComplete="email"
                        className={`w-full p-3 bg-black/50 border rounded-lg text-white placeholder-gray-500 focus:ring-1 focus:ring-white transition outline-none ${
                            linkState === 'error' ? 'border-red-500 ring-red-500' : 'border-gray-600 focus:border-white'
                        }`}
                        aria-label="Email"
                        onKeyDown={(e) => e.key === 'Enter' && handleSendLink()}
                    />
                    {linkState === 'error' && <p className="text-red-400 text-xs mt-2">Couldn't send the link. Try again in a minute.</p>}

                    <div className="mt-6 flex justify-end">
                        <button
                            onClick={handleSendLink}
                            disabled={!emailOk || linkState === 'sending'}
                            className="px-6 py-2.5 text-sm font-bold text-black bg-white rounded-lg hover:bg-gray-200 disabled:bg-gray-700 disabled:text-gray-500 disabled:cursor-not-allowed transition-all active:scale-[0.98]"
                        >
                            {linkState === 'sending' ? 'Sending…' : 'Send link'}
                        </button>
                    </div>
                  </>
                )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
