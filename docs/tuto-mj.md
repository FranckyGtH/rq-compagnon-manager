# RQ compagnon Manager v0.18.15 · Tuto express MJ

Ouvre la macro **RQ compagnon Manager DM (Module)** avec ton compte MJ. Tu publies les récompenses pour toute l’équipe, puis tu vérifies et appliques les choix personnage par personnage.

## 1. Créer l’équipe

1. Dans **Maintenance**, sélectionne chaque personnage qui n’a pas encore de dossier privé, puis clique sur **Initialize / migrate character**. C’est à faire une fois par personnage.
2. Dans **Teams**, choisis **New team**, renseigne **Team name**, coche les personnages dans **World characters**, puis clique sur **Save team**. Pour modifier l’équipe plus tard, sélectionne-la dans **Saved team**.

## 2. Préparer le brouillon et les Awards

1. Dans **Distribution Rounds → Prepare a new distribution**, sélectionne l’équipe, nomme la distribution et saisis les XP, TP et DP **par personnage**. **Add reward** ajoute une récompense saisonnière. **Include** règle la présence de chaque membre, **Skip** retire ses récompenses saisonnières et les champs **override** remplacent ses montants.
2. Clique sur **Save draft** ou **Preview distribution**. Le brouillon reste dans le compendium privé et réapparaît sous **Follow-up** avec le statut **Draft**. Clique sur son nom pour le rouvrir.
3. Va dans **Character**, filtre par **Team** si besoin, sélectionne un membre inclus et ouvre **Awards**. Renseigne les ticks, les bonus de compétence, passion ou rune, ou la variation de **Reputation**. Clique sur **Save awards to draft** pour rattacher ces récompenses au brouillon ouvert. Répète l’opération pour chaque personnage concerné.
4. Retourne dans **Distribution Rounds → Preview distribution** et vérifie la colonne **Awards**. L’aperçu peut aussi rattacher des Awards déjà enregistrés seuls sur une fiche. Si une autre distribution contient des budgets ou des demandes en cours, termine-la ou exclus le personnage, puis relance l’aperçu.
5. Pour garder un point de restauration, laisse l’option de sauvegarde cochée. Clique sur **Publish to … character(s)** pour envoyer les récompenses. Le brouillon est privé jusqu’à cet envoi. Ensuite, le PJ peut cliquer sur **Refresh** et retrouver les récompenses directes en haut de **XP / TP**, sous **DM awards**, et les choix de saison dans **Season training**.

## 3. Examiner les demandes

Dans **Distribution Rounds → Follow-up**, sélectionne la distribution et clique sur **Refresh status**. **Awaiting player** indique que le joueur doit encore enregistrer ses choix. **Request saved** indique qu’ils sont prêts à être examinés. Clique sur le nom du personnage pour ouvrir **Character → Summary**.

| Onglet | Ce que tu vérifies ou ajustes |
| --- | --- |
| **XP / TP** | Vérifie les compétences, runes, passions et styles de combat, les points alloués et les nouvelles valeurs prévues. Si tu corriges les choix, clique sur **Save changes**. |
| **Season training** | Vérifie chaque récompense et le choix du joueur entre **2 TP** et **1 Stat Tick**. Les TP s’ajoutent au budget et le tick va à la caractéristique sélectionnée. |
| **Characteristics** | Consulte les valeurs, les plafonds, les compteurs et les coûts. **Collect Experience ticks** convertit les coches Experience de la fiche en ticks accumulés. Les réglages **Initial DEX** et **Species maximum** se trouvent aussi ici. |
| **Downtime** | Vérifie les DP demandés et la cible d’un éventuel **Training**. Ouvre **DM details / publish response** pour saisir le coût en DP, choisir de l’afficher au PJ, publier une réponse ou garder une note secrète. Pour clôturer l’activité lors de l’application, coche **Complete when progression is applied**, puis clique sur **Save details / publish response**. |

## 4. Appliquer et vérifier

1. Reviens dans **Summary**. Vérifie les XP, TP et DP restants, les changements prévus, les saisons, les **DM awards** et les demandes de downtime. Si **Spend characteristic ticks** apparaît, coche les caractéristiques à augmenter de **+1**. Le coût affiché tient compte du solde disponible, y compris les ticks saisonniers et les ticks attribués dans **Awards**.
2. Si tu veux une copie externe, ouvre **Backup and distribution options** et utilise **Export DM backup (JSON)** ou coche **Export after update**. Clique sur **Apply progression to sheet**, puis confirme. Après réussite, les budgets de la distribution reviennent à zéro. Les points non utilisés sont archivés et les demandes appliquées sont retirées.
3. Dans **Obsidian summary**, sélectionne **Last applied distribution**, puis **Copy Markdown**. Dans **Follow-up**, actualise le suivi pour retrouver le statut **Applied**.

En cas d’interruption, utilise **Resume sending** pour un envoi groupé ou **Resume interrupted update** dans **Summary** pour une application individuelle. Les sauvegardes prises avant l’envoi se retrouvent dans **Follow-up → Pre-distribution backups**.
