import { useEffect } from 'react';
import { ShieldAlert, X } from 'lucide-react';

export type LegalTab = 'mentions' | 'cgu' | 'confidentialite';

interface LegalModalProps {
  activeTab: LegalTab | null;
  contactEmail?: string;
  onChangeTab: (tab: LegalTab) => void;
  onClose: () => void;
}

const TABS: Array<{ id: LegalTab; label: string }> = [
  { id: 'mentions', label: 'Mentions légales' },
  { id: 'cgu', label: 'CGU & abonnement' },
  { id: 'confidentialite', label: 'Confidentialité' },
];

export function LegalModal({ activeTab, contactEmail, onChangeTab, onClose }: LegalModalProps) {
  useEffect(() => {
    if (!activeTab) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [activeTab, onClose]);

  if (!activeTab) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4 pt-[calc(1rem+var(--tg-safe-top))] pb-[calc(1rem+var(--tg-safe-bottom))] bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border border-slate-700/80 bg-[#0B111E] shadow-2xl shadow-black/70 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 sm:px-6 py-4 border-b border-slate-800/90 flex items-center justify-between gap-4">
          <h2 id="legal-modal-title" className="font-display text-lg font-bold text-white">
            Informations légales · CoteMaître
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 sm:px-6 pt-4 flex flex-wrap gap-2 border-b border-slate-800/70 pb-3">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-sm text-slate-300 leading-relaxed">
          {activeTab === 'mentions' && (
            <>
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3 text-xs text-amber-200">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <p>
                  <strong>Public majeur (18+) :</strong> CoteMaître fournit uniquement des analyses sportives à titre informatif. Le site n’est pas un opérateur de paris, ne prend aucune mise et ne garantit aucun gain.
                </p>
              </div>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-white">Éditeur du service</h3>
                <p>
                  CoteMaître est une plateforme indépendante d’analyses football européennes automatisées (Ligue 1, Premier League, Ligue des Champions, La Liga, Serie A, Bundesliga).
                </p>
                {contactEmail ? (
                  <p className="text-xs text-slate-300">
                    Contact support :{' '}
                    <a
                      href={`mailto:${contactEmail}`}
                      className="text-emerald-400 hover:text-emerald-300 underline underline-offset-2"
                    >
                      {contactEmail}
                    </a>
                  </p>
                ) : (
                  <p className="text-xs text-slate-400">
                    Avant le lancement commercial public, ajoutez votre adresse e-mail de support depuis l’espace administrateur (onglet Réseaux & site).
                  </p>
                )}
              </section>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-white">Nature des informations</h3>
                <p>
                  Les prédictions publiées reposent sur des statistiques de forme récente, des confrontations directes et une lecture automatisée d’avant-match. Elles comportent une part d’incertitude inhérente au sport et doivent toujours être consultées avec discernement.
                </p>
              </section>
            </>
          )}

          {activeTab === 'cgu' && (
            <>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-white">Accès gratuit</h3>
                <p>
                  Chaque journée calendaire, une prédiction portant sur un match du jour est proposée gratuitement. Une fois le coup d’envoi donné, elle est retirée et la prochaine sélection gratuite devient disponible le lendemain.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-white">Abonnement Pro</h3>
                <p>
                  L’abonnement Pro donne accès à toutes les prédictions actives des 6 compétitions suivies au tarif de <strong>500 FCFA le premier mois</strong> (offre de bienvenue valable une seule fois par compte), puis <strong>2 000 FCFA par mois</strong>.
                </p>
                <p>
                  Les analyses sont publiées avant le coup d’envoi et actualisées automatiquement si nécessaire jusqu’au début du match. Le service est sans engagement : à l’échéance d’une période de 30 jours non renouvelée, le compte repasse automatiquement en accès gratuit.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-white">Usage responsable</h3>
                <p>
                  Le service est réservé aux personnes âgées de 18 ans et plus. CoteMaître décline toute responsabilité en cas de pertes liées à des décisions personnelles prises à partir des informations publiées.
                </p>
              </section>
            </>
          )}

          {activeTab === 'confidentialite' && (
            <>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-white">Données collectées</h3>
                <p>
                  Lors de la connexion avec Google, nous enregistrons uniquement votre nom d’affichage, votre adresse e-mail, votre identifiant de compte, votre offre (Gratuit ou Pro), l’échéance de votre abonnement et si l’offre de bienvenue du premier mois a déjà été utilisée.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-white">Protection & accès</h3>
                <p>
                  Votre compte est hébergé sur Firebase avec des règles de sécurité strictes : seul vous (et l’administrateur vérifié pour le suivi du service) pouvez consulter votre profil. Vos données ne sont ni vendues ni transmises à des tiers publicitaires.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-white">Vos droits</h3>
                <p>
                  Vous pouvez à tout moment vous déconnecter ou demander la suppression de vos informations personnelles auprès de l’éditeur du service
                  {contactEmail ? (
                    <>
                      {' '}à l’adresse{' '}
                      <a
                        href={`mailto:${contactEmail}`}
                        className="text-emerald-400 hover:text-emerald-300 underline underline-offset-2"
                      >
                        {contactEmail}
                      </a>
                    </>
                  ) : null}
                  .
                </p>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
