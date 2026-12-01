/**
 * Comptes de test : les parcours automatisés (y compris ceux rejoués en production) créent des comptes dans le
 * domaine réservé « e2e.local » (non routable : aucune personne réelle ne peut l'utiliser). Leurs données
 * (articles, annonces, collections) sont invisibles des visiteurs réels ; un compte de test les voit, pour que les
 * parcours restent vérifiables. L'administrateur peut les purger définitivement.
 */
export const TEST_DOMAIN = "e2e.local";
export const isTestEmail = (email: string | null | undefined) => !!email && email.toLowerCase().endsWith(`@${TEST_DOMAIN}`);
/** Fragment SQL : vrai si le vendeur (colonne `col`) n'est pas un compte de test, sauf pour un visiteur de test. */
export function realSeller(viewerEmail: string | null | undefined, col = "l.seller_id"): string {
  return isTestEmail(viewerEmail) ? "TRUE" : `NOT EXISTS (SELECT 1 FROM users tu WHERE tu.id=${col} AND tu.email LIKE '%@${TEST_DOMAIN}')`;
}
