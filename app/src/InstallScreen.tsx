// « Installer l'appli » : MyTeacher dans sa propre fenêtre, avec son icône, sur PC et téléphone.
import { installSteps, promptInstall, useCanPrompt, useInstalled } from './install';
import { t } from './i18n';

export function InstallScreen({ onBack }: { onBack: () => void }) {
  const installed = useInstalled();
  const canPrompt = useCanPrompt();
  const { where, steps } = installSteps();
  return (
    <main className="setup install">
      <header className="account"><button className="ghost" onClick={onBack}>{t('← Retour')}</button></header>
      <img src="/icon-192.png" width={88} height={88} alt="" />
      <h1>{installed ? t('L’appli est installée') : t('Installer MyTeacher')}</h1>
      {installed ? (
        <p className="lead">{t('Ouvre-la depuis son icône, comme tes autres applications.')}</p>
      ) : (
        <>
          <p className="lead">{t('MyTeacher aura son icône et sa propre fenêtre, sans barre d’adresse. C’est gratuit et ton compte reste le même.')}</p>
          {canPrompt ? (
            <button className="start" onClick={() => void promptInstall()}>{t('Installer')}</button>
          ) : (
            <section className="card">
              <h2>{t(where)}</h2>
              <ol>{steps.map((s) => <li key={s}>{t(s)}</li>)}</ol>
            </section>
          )}
          <p className="muted">{t('Sur un autre appareil, ouvre cette même adresse et connecte-toi : tu retrouveras ce bouton.')}</p>
        </>
      )}
    </main>
  );
}
