# RQ compagnon Manager v0.18.9 · Tuto express MJ

Ouvre la macro **RQ compagnon Manager DM (Module)** avec ton compte MJ. Tu publies les récompenses pour toute l’équipe, puis tu vérifies et appliques les choix personnage par personnage.

## 1. Créer l’équipe

1. Dans **Maintenance**, sélectionne chaque personnage qui n’a pas encore de dossier privé, puis clique sur **Initialize / migrate character**. C’est à faire une fois par personnage.
2. Dans **Teams**, choisis **New team**, renseigne **Team name**, coche les personnages dans **World characters**, puis clique sur **Save team**. Pour modifier l’équipe plus tard, sélectionne-la dans **Saved team**.

## 2. Publier une distribution

1. Va dans **Distribution Rounds → Prepare a new distribution**. Sélectionne l’équipe, donne un nom à la distribution et saisis les XP, TP et DP **par personnage**.
2. Pour ajouter une récompense saisonnière, choisis la saison puis clique sur **Add reward**. Tu peux répéter l’opération. Utilise **Skip** pour retirer les récompenses saisonnières d’un personnage, **Include** pour inclure ou exclure un personnage, et les champs **override** pour remplacer ses montants. Un champ vide reprend le montant commun. Saisis **0** pour ne rien attribuer dans cette ressource.
3. Clique sur **Preview distribution** et vérifie les montants. Une ligne **Blocked**, par exemple si une distribution est déjà ouverte pour cette fiche, empêche l’envoi tant que le personnage est inclus. Corrige le problème ou décoche **Include**, puis relance l’aperçu.
4. L’option **Back up included characters and their private dossiers before sending** est cochée par défaut. Laisse-la cochée pour créer un point de restauration dans le compendium privé, puis clique sur **Publish to … character(s)**. Les joueurs peuvent alors actualiser le Manager PC, faire leurs choix et cliquer sur **Save requests**.

## 3. Examiner les demandes

Dans **Distribution Rounds → Follow-up**, sélectionne la distribution et clique sur **Refresh status**. **Awaiting player** indique que le joueur doit encore enregistrer ses choix. **Request saved** indique qu’ils sont prêts à être examinés. Clique sur le nom du personnage pour ouvrir **Character → Summary**.

| Onglet | Ce que tu vérifies ou ajustes |
| --- | --- |
| **XP / TP** | Vérifie les compétences, runes, passions et styles de combat, les points alloués et les nouvelles valeurs prévues. Si tu corriges les choix, clique sur **Save changes**. |
| **Season training** | Vérifie chaque récompense et le choix du joueur entre **2 TP** et **1 Stat Tick**. Les TP s’ajoutent au budget et le tick va à la caractéristique sélectionnée. |
| **Characteristics** | Consulte les valeurs, les plafonds, les compteurs et les coûts. **Collect Experience ticks** convertit les coches Experience de la fiche en ticks accumulés. Les réglages **Initial DEX** et **Species maximum** se trouvent aussi ici. |
| **Downtime** | Vérifie les DP demandés et la cible d’un éventuel **Training**. Ouvre **DM details / publish response** pour saisir le coût en DP, choisir de l’afficher au PJ, publier une réponse ou garder une note secrète. Pour clôturer l’activité lors de l’application, coche **Complete when progression is applied**, puis clique sur **Save details / publish response**. |

## 4. Appliquer et vérifier

1. Reviens dans **Summary**. Vérifie les XP, TP et DP restants, les changements prévus, les saisons et les demandes de downtime. Si **Spend characteristic ticks** apparaît, coche les caractéristiques à augmenter de **+1**. Le coût affiché tient compte du solde disponible, y compris les ticks saisonniers du cycle.
2. Si tu veux une copie externe, ouvre **Backup and distribution options** et utilise **Export DM backup (JSON)** ou coche **Export after update**. Clique sur **Apply progression to sheet**, puis confirme. Après réussite, les budgets de la distribution reviennent à zéro. Les points non utilisés sont archivés et les demandes appliquées sont retirées.
3. Dans **Obsidian summary**, sélectionne **Last applied distribution**, puis **Copy Markdown**. Dans **Follow-up**, actualise le suivi pour retrouver le statut **Applied**.

En cas d’interruption, utilise **Resume sending** pour un envoi groupé ou **Resume interrupted update** dans **Summary** pour une application individuelle. Les sauvegardes prises avant l’envoi se retrouvent dans **Follow-up → Pre-distribution backups**.
