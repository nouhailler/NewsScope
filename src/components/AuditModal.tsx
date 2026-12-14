import React from 'react';

interface AuditModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AuditModal: React.FC<AuditModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div
        className="relative w-full max-w-xl max-h-[88vh] flex flex-col bg-surface rounded-xl overflow-hidden shadow-2xl border border-primary-container/30 font-['Geist'] text-xs text-on-surface"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-surface-container p-4 flex items-center justify-between border-b border-surface-container-high">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary-container/15 flex items-center justify-center text-primary-container">
              <span className="material-symbols-outlined text-[20px]">menu_book</span>
            </div>
            <div>
              <h2 className="font-['Newsreader'] text-base font-semibold text-on-surface">
                Audit Initial Phase 0 • Spécification
              </h2>
              <span className="font-mono text-[10px] text-on-surface-variant">
                VALIDATION CONFORMITÉ & RÉSILIENCE SOUVERAINE
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-surface-container-high text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Content */}
        <div className="p-4 overflow-y-auto space-y-3 leading-relaxed font-['Source_Serif_4'] text-xs sm:text-[13px] text-on-surface-variant">
          <div className="p-3 rounded-lg bg-surface-container-low border border-surface-container-high space-y-1.5 font-['Geist']">
            <span className="text-primary-container font-bold uppercase text-xs flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px]">check_circle</span>
              Conclusions de l'Audit Phase 0
            </span>
            <p className="text-xs text-on-surface">
              L'architecture de NewsScope Wire a été soumise à une vérification complète
              d'isolation cryptographique, de respect des droits voisins (UE 2019/790) et
              d'intégrité PWA.
            </p>
          </div>

          <h3 className="font-['Newsreader'] text-sm font-semibold text-on-surface pt-1">
            1. Zéro Tiers & Zéro Cookie (RGPD Strict)
          </h3>
          <p>
            L'application n'injecte aucun pixel traceur, script d'audience commercial ou cookie
            de session. Toutes les métadonnées de lecture sont traitées en mémoire isolée et
            conservées localement dans le partitionnement IndexedDB du navigateur client.
          </p>

          <h3 className="font-['Newsreader'] text-sm font-semibold text-on-surface pt-1">
            2. Déontologie Éditoriale & Anti-Paywall Bypassing
          </h3>
          <p>
            NewsScope respecte l'article 15 de la directive européenne 2019/790 : seuls les courts
            extraits officiels, titres canoniques et métadonnées d'attribution sont affichés.
            Aucun contenu sous paywall n'est scrappé ou republié intégralement. Les utilisateurs
            sont systématiquement redirigés vers les sources originales par liens assainis de tout
            traceur.
          </p>

          <h3 className="font-['Newsreader'] text-sm font-semibold text-on-surface pt-1">
            3. Souveraineté & Coût 0 € / Mois
          </h3>
          <p>
            Grâce à l'exécution 100% côté client combinée au réseau de bordure Cloudflare Pages
            (fonctions Edge sans logs), le coût d'infrastructure est strictement nul et la
            résilience face aux coupures réseau est absolue via le cache Service Worker.
          </p>
        </div>

        {/* Footer */}
        <div className="p-3 bg-surface-container flex items-center justify-between border-t border-surface-container-high">
          <span className="font-mono text-[10px] text-outline">
            Certificat SIG-2025-03-30 · Phase 0 Validée
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-primary-container text-on-primary-container font-['Geist'] text-xs font-bold hover:bg-primary transition-colors"
          >
            Fermer la spécification
          </button>
        </div>
      </div>
    </div>
  );
};
