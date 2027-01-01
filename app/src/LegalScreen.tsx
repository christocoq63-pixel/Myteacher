// Page publique /conditions : conditions générales de vente et données personnelles (RGPD).
// En français seulement : c'est le texte qui fait foi. Les informations du vendeur viennent de shared/legal.json.
import type { ReactNode } from 'react';
import legal from '../../shared/legal.json';
import { currentUi, t } from './i18n';

const { seller, mediator } = legal;
/** Information obligatoire encore absente de legal.json : visible, et la vente reste fermée (server/billing.ts). */
const info = (value: string, what: string): ReactNode => value || <mark>[{what} : à compléter]</mark>;

const WITHDRAWAL = `Bonjour,

Je vous notifie ma rétractation du contrat portant sur l’abonnement MyTeacher.

Nom et prénom :
Adresse e-mail du compte :
Date de l’abonnement :
Date du jour :
`;

export function LegalScreen() {
  const mail = seller.email ? <a href={`mailto:${seller.email}`}>{seller.email}</a> : info('', 'e-mail de contact');
  const withdraw = `mailto:${seller.email}?subject=${encodeURIComponent('Rétractation MyTeacher')}&body=${encodeURIComponent(WITHDRAWAL)}`;
  return (
    <main className="setup legal" lang="fr">
      <header className="account"><a href="/">{t('← Retour')}</a></header>
      <h1>Conditions de vente et données personnelles</h1>
      <p className="muted">Version du {new Date(legal.version).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
      {currentUi() !== 'fr' && <p className="card" lang={currentUi()}>{t('Ce texte est en français : c’est la version qui fait foi. Le traducteur de ton navigateur peut t’aider à le lire.')}</p>}
      <nav className="legal-nav"><a href="#cgv">Conditions de vente</a><a href="#retractation">Rétractation</a><a href="#rgpd">Données personnelles (RGPD)</a></nav>

      <h2 id="cgv">1. Le vendeur</h2>
      <p>
        MyTeacher est édité et vendu par {info(seller.name, 'nom de l’entreprise')}, {info(seller.form, 'forme juridique et capital')},
        immatriculée sous le numéro {info(seller.registration, 'SIREN / RCS')}{seller.vat && <>, TVA intracommunautaire {seller.vat}</>},
        dont le siège est situé {info(seller.address, 'adresse')}.
      </p>
      <p>Responsable de la publication : {info(seller.director, 'nom du responsable')}. Contact : {mail}{seller.phone && <>, {seller.phone}</>}. Hébergeur de l’application : OVH SAS, 2 rue Kellermann, 59100 Roubaix, France.</p>

      <h2>2. Le service</h2>
      <p>MyTeacher est une application d’apprentissage des langues : conversations à l’oral, exercices, vocabulaire, lecture et traducteur.</p>
      <p><b>Les profs de MyTeacher sont des intelligences artificielles, pas des personnes.</b> Leur voix est synthétique. Ils peuvent se tromper : leurs explications, corrections et évaluations de niveau sont une aide à l’apprentissage et n’ont pas valeur de diplôme ou de certification.</p>
      <p>Il faut une connexion internet, un navigateur récent et un microphone.</p>

      <h2>3. L’essai gratuit</h2>
      <p>À la création du compte, l’élève dispose d’un essai gratuit de <b>15 jours</b>, dans la limite de <b>225 minutes</b> de cours. Aucune carte bancaire n’est demandée. À la fin, l’essai s’arrête tout seul : rien n’est prélevé et aucun abonnement ne démarre sans l’accord de l’élève. Un seul essai est offert par personne.</p>

      <h2>4. L’abonnement et les prix</h2>
      <p>L’abonnement est proposé au mois ou à l’année. Il donne droit à <b>900 minutes de cours par mois</b>, dans une langue. Les minutes non utilisées ne sont pas reportées sur le mois suivant. Les prix, toutes taxes comprises, sont affichés en euros dans l’application avant le paiement.</p>
      <p>L’abonnement est en vente pour les élèves qui habitent dans l’Union européenne, départements français d’outre-mer compris, ou à Monaco. Ailleurs, seul l’essai gratuit est proposé pour le moment.</p>
      <p>Pour s’abonner, l’élève doit être majeur ou avoir l’accord de la personne qui exerce l’autorité parentale.</p>

      <h2>5. Le paiement et le renouvellement</h2>
      <p>Le paiement se fait en ligne par l’intermédiaire de Stripe. Le premier prélèvement a lieu à la souscription. L’abonnement se renouvelle ensuite automatiquement, chaque mois ou chaque année selon la formule, jusqu’à sa résiliation.</p>
      <p>Pour un abonnement à l’année, l’élève est prévenu par e-mail de la date limite pour s’opposer au renouvellement, au plus tôt trois mois et au plus tard un mois avant celle-ci. À défaut, il peut mettre fin à l’abonnement à tout moment après le renouvellement et être remboursé de la période non utilisée.</p>
      <p>Si un paiement est refusé, l’accès aux cours est maintenu 3 jours pour permettre de changer de carte, puis suspendu jusqu’au règlement. Un changement de prix est annoncé par e-mail au moins 30 jours à l’avance et ne s’applique qu’au renouvellement suivant.</p>

      <h2>6. La résiliation</h2>
      <p>L’élève peut résilier à tout moment, sans frais, dans l’application : <b>Mon compte → Mon abonnement → Gérer mon abonnement</b>, ou en écrivant à {mail}. La résiliation prend effet à la fin de la période déjà payée ; les cours restent accessibles jusque-là.</p>

      <h2 id="retractation">7. Le droit de rétractation</h2>
      <p>L’élève consommateur dispose de <b>14 jours</b> à partir de la souscription pour se rétracter, sans donner de raison. En s’abonnant, il demande que le service commence immédiatement. S’il se rétracte, il est remboursé dans les 14 jours, par le même moyen de paiement ; seul un montant proportionnel au service fourni jusqu’à sa rétractation peut être retenu.</p>
      <p>Il suffit d’une déclaration claire, par exemple avec le lien ci-dessous, qui prépare un e-mail. Nous en accusons réception sans délai.</p>
      <p>{seller.email ? <a href={withdraw}><b>Se rétracter du contrat ici</b></a> : info('', 'e-mail de contact, nécessaire au lien de rétractation')}</p>

      <h2>8. Garanties et responsabilité</h2>
      <p>Le service bénéficie de la garantie légale de conformité des services numériques (articles L. 224-25-12 et suivants du Code de la consommation) pendant toute la durée de l’abonnement. En cas de défaut, l’élève peut demander la mise en conformité, puis à défaut une réduction du prix ou la fin du contrat.</p>
      <p>Nous faisons le nécessaire pour que le service soit disponible, mais il peut être interrompu pour une mise à jour ou une panne d’un prestataire. Une interruption durable ouvre droit à une prolongation ou à un remboursement proportionnel. Rien dans ces conditions ne limite les droits que la loi donne au consommateur.</p>

      <h2>9. Le bon usage</h2>
      <p>Le compte est personnel. Il est interdit de le partager ou de le revendre, de détourner le service de l’apprentissage des langues ou de perturber son fonctionnement. En cas de manquement grave, le compte peut être suspendu après information de l’élève.</p>

      <h2>10. Réclamations et litiges</h2>
      <p>Il faut d’abord écrire à {mail}. Si la réponse ne convient pas, l’élève consommateur peut saisir gratuitement le médiateur : {info(mediator.name, 'médiateur de la consommation')}, {info(mediator.address, 'adresse du médiateur')}, {mediator.website ? <a href={mediator.website}>{mediator.website}</a> : info('', 'site du médiateur')}.</p>
      <p>Le contrat est soumis au droit français. Le consommateur garde la protection des règles impératives de son pays de résidence et peut saisir le tribunal de son domicile.</p>

      <h2 id="rgpd">11. Données personnelles (RGPD)</h2>
      <p>Le responsable du traitement est le vendeur désigné au point 1. Pour toute question ou pour exercer tes droits : {mail}.</p>

      <h3>Les données utilisées et pourquoi</h3>
      <div className="legal-table"><table>
        <thead><tr><th>Données</th><th>Pour quoi faire</th><th>Base légale</th></tr></thead>
        <tbody>
          <tr><td>E-mail et mot de passe (chiffré), nom, prénom, adresse, téléphone, société et numéro de TVA si tu les donnes (le nom de la société est cherché dans l’annuaire public des entreprises, et le numéro vérifié auprès de la Commission européenne, quand tu le demandes)</td><td>Créer et gérer le compte, l’abonnement et la facturation</td><td>Contrat</td></tr>
          <tr><td>Voix pendant les cours et le traducteur</td><td>La transformer en texte pour que le prof puisse répondre. L’application n’enregistre pas le son, et nous demandons à Deepgram, qui fait la transcription, de ne pas l’utiliser pour améliorer ses modèles.</td><td>Contrat</td></tr>
          <tr><td>Ce que tu dis en cours (notes du prof et derniers échanges écrits), erreurs, niveau, vocabulaire, exercices, lectures, planning, temps de travail</td><td>Adapter les cours, permettre au prof de se souvenir de toi et décompter les minutes</td><td>Contrat</td></tr>
          <tr><td>Téléphone ou e-mail, heure du cours</td><td>Envoyer un rappel avant le cours, si tu l’as demandé</td><td>Contrat</td></tr>
          <tr><td>Paiements et factures (jamais le numéro de carte, que seul Stripe connaît)</td><td>Encaisser l’abonnement et tenir la comptabilité</td><td>Contrat et obligation légale</td></tr>
          <tr><td>Journaux techniques du serveur</td><td>Sécurité et dépannage</td><td>Intérêt légitime</td></tr>
        </tbody>
      </table></div>
      <p>Évite de confier au prof des informations sensibles (santé, religion, opinions…) ou des secrets : ils ne sont pas nécessaires aux cours. Tes données ne sont ni vendues, ni utilisées pour de la publicité. Aucune décision produisant des effets juridiques n’est prise automatiquement à ton sujet.</p>

      <h3>Qui y a accès</h3>
      <p>Les administrateurs de MyTeacher, pour t’aider et suivre la qualité des cours, y compris les notes que les profs gardent sur toi. Et nos prestataires, chacun pour sa tâche :</p>
      <ul>
        <li><b>Supabase</b> : comptes et base de données</li>
        <li><b>OVH</b> : hébergement de l’application</li>
        <li><b>LiveKit</b> : transport du son en direct</li>
        <li><b>Deepgram</b> : transcription de la voix, certaines voix de profs</li>
        <li><b>Microsoft Azure</b> et <b>ElevenLabs</b> : voix des profs</li>
        <li><b>Anthropic</b> et <b>Mistral AI</b> : intelligence artificielle des profs, des exercices et du traducteur</li>
        <li><b>Simli</b> : image animée, seulement si tu choisis un prof en vidéo</li>
        <li><b>Brevo</b> : envoi des rappels</li>
        <li><b>Stripe</b> : paiement</li>
      </ul>
      <p>Certains de ces prestataires traitent des données hors de l’Union européenne, notamment aux États-Unis. Ces transferts s’appuient sur une décision d’adéquation de la Commission européenne ou sur ses clauses contractuelles types. Écris-nous pour en obtenir une copie.</p>

      <h3>Combien de temps</h3>
      <p>Les données du compte et des cours sont gardées tant que le compte existe, puis effacées à sa suppression. Les factures sont conservées 10 ans, comme la loi l’impose.</p>

      <h3>Tes droits</h3>
      <p>Tu peux demander l’accès à tes données, leur correction, leur effacement, leur copie dans un format réutilisable, la limitation de leur usage, et t’opposer à celui fondé sur l’intérêt légitime. Tu peux aussi donner des consignes sur leur sort après ton décès. Écris à {mail} : nous répondons dans un délai d’un mois. Si tu n’es pas satisfait, tu peux adresser une réclamation à la <a href="https://www.cnil.fr/fr/plaintes" target="_blank" rel="noreferrer">CNIL</a>.</p>
      <p>En France, avant 15 ans, l’accord d’un parent est nécessaire pour créer un compte.</p>

      <h3>Cookies</h3>
      <p>MyTeacher n’utilise ni publicité, ni mesure d’audience. L’application garde seulement sur ton appareil ce qui est indispensable : ta connexion et tes réglages.</p>
    </main>
  );
}
