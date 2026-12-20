# Tester RQ compagnon Manager 0.18.17

Configuration : Foundry VTT 14 Stable Build 367 et RuneQuest Glorantha 6.1.1. Le paquet conserve l’identifiant companion-manager. Tester dans une copie du monde. Les deux managers passent en v0.18.17.

## Installation sur The Forge

1. Utiliser le ZIP RQ_Compagnon_Manager_Module_v0.18.17.zip. Dans The Forge, ouvrir **My Foundry → Summon Import Wizard** et importer ce paquet personnalisé.
2. Si l’assistant propose d’installer les paquets reconnus depuis le Bazaar, désactiver l’option pour cet import. Vérifier la version 0.18.17 dans **Analyze** avant de terminer.
3. Redémarrer le serveur, ouvrir le monde de test comme MJ et vérifier que le module est actif dans **Manage Modules**. Utiliser la macro existante **RQ compagnon Manager DM (Module)**. Les macros autonomes ne sont pas modifiées par l’installation.

Pour essayer les macros, copier les deux fichiers DM et PC v0.18.17 dans leurs macros **Script** respectives. Choisir l’une des deux méthodes pour l’essai. Le module retire automatiquement l’accès d’un compte qui perd la propriété de la fiche si un MJ est connecté. En mode macros seules, republier les droits depuis Maintenance quand les propriétaires changent.

## Cycle à tester

1. Dans **Maintenance**, initialiser les dossiers de test qui n’en ont pas encore. Les journaux sont stockés dans le compendium privé habituel.
2. Dans **Teams**, enregistrer une équipe de trois personnages. Préparer une distribution dans **Distribution Rounds** avec 5 XP, 2 TP et 3 DP. Saisir 6 dans **XP override** pour un membre. Ajouter une récompense Earth si souhaité.
3. Sur le troisième personnage, garder une distribution déjà ouverte. Vérifier que l’aperçu le marque **Blocked** et empêche l’envoi. Décocher **Include** pour ce membre, puis relancer l’aperçu et publier. Ses points et ses demandes doivent rester inchangés.
4. Sur une fiche destinataire, ouvrir le Manager PC 0.17.3, enregistrer une demande. Dans le tableau de suivi MJ, utiliser **Refresh status**, puis ouvrir cette fiche via son nom. Vérifier et appliquer la demande depuis le Manager DM. Le suivi doit afficher **Applied** à l’actualisation.
5. Fermer puis rouvrir le Manager DM. Vérifier que l’équipe et la distribution restent disponibles et que les montants publiés sont conservés dans le compendium privé.

Si l’envoi s’interrompt, rouvrir la distribution dans **Follow-up** puis cliquer sur **Resume sending**. Les lignes déjà publiées ne sont pas renvoyées. Si le suivi demande une réparation dans **Maintenance**, résoudre ce cas avant de reprendre. Les fiches qui ont changé depuis l’aperçu sont bloquées pour préserver les points et les demandes.

## Annulation et récupération

- Dans **Distribution Rounds → Follow-up**, sélectionner la distribution puis **Cancel distribution**. Les lignes déjà appliquées restent **Applied** ; les autres deviennent **Cancelled**. Les points, récompenses et demandes non traités sont retirés. En cas d’interruption, utiliser **Resume cancellation**.
- Pour annuler une seule fiche, ouvrir **Character → Summary → Cancel open distribution**.
- Dans le même panneau, **Repair / rebuild from sheet** recrée les pages manquantes si les données privées sont encore lisibles. Si le journal a disparu ou est endommagé, choisir de préférence un export complet du Manager DM et cliquer sur **Rebuild from backup**. Un export Foundry natif n’inclut pas le dossier privé. Sans sauvegarde, les notes publiques servent de point de départ ; les données privées absentes ne peuvent pas être reconstituées. Le journal endommagé, s’il existe encore, est conservé.
- Pour tester les saisons, ajouter deux récompenses en MJ. Elles s’affichent côte à côte dans **Season training**. En PJ, choisir **2 TP** sur les deux pour vérifier le total de **+4 TP**, ou choisir une caractéristique pour l’une et **2 TP** pour l’autre.

## Alléger les notes de la fiche

Dans **Character → Downtime**, ouvrir **Archive closed activities from player view**, sélectionner les activités closes dont le PJ a lu le résultat, puis cliquer sur **Archive selected**. Après actualisation, les lignes disparaissent de la liste de travail PJ, mais restent dans son journal de bord si le MJ l’a publié. Le MJ retrouve les détails dans le compendium privé. Les demandes et récompenses en cours restent sur la fiche.

L’administration et la restauration se trouvent dans **Maintenance**. Le résumé Obsidian et l’annulation d’une distribution individuelle restent dans **Character → Summary**.

## Journal de bord et validation

1. Donner explicitement au joueur le droit **Owner** sur la fiche. Dans **DM → Maintenance → Player logbook access**, cocher ce compte et cliquer sur **Save access / publish logbook**. Le journal Foundry utilise **Observer** pour ce compte et **None** par défaut.
2. Ouvrir **Logbook** dans le Manager PJ. Vérifier les ticks et les résultats publics, puis vérifier depuis un autre compte que le journal est inaccessible. En cas de transfert de personnage, vérifier les lecteurs dans Maintenance. La première publication affiche le dernier état des anciennes activités ; les résultats successifs sont conservés à partir de cette publication.
3. Enregistrer une demande PJ, puis l’ouvrir dans le Manager DM. Dans **Character → Summary**, vérifier les points, les valeurs, les choix saisonniers, les ticks et les tâches de downtime. Utiliser **Apply progression to sheet** en bas de cet onglet.

## Sauvegarde avant une distribution d’équipe

Dans **Distribution Rounds**, après l’aperçu, laisser cochée **Back up included characters and their private dossiers before sending** pour enregistrer les fiches incluses et les dossiers correspondants. Si un enregistrement échoue, l’envoi attend. **Resume sending** reprend la sauvegarde ; si une fiche a changé entre-temps, annuler cette distribution et refaire l’aperçu.

Dans **Follow-up → Pre-distribution backups**, choisir un personnage pour exporter son JSON ou prévisualiser sa restauration. La restauration remplace les changements ultérieurs sur la fiche et dans son état privé (ticks, progression, downtime et notes privées). Elle ne remonte pas le journal PJ. Si le dossier du personnage a été supprimé, exporter son JSON et utiliser **Maintenance → Rebuild from backup** avant de restaurer la fiche.

## Tester les actions simplifiées

1. Côté PJ, ouvrir une activité de downtime, renseigner ses champs, puis cliquer directement sur **Save requests**. En laissant un champ obligatoire vide, vérifier que les autres saisies restent présentes. **Refresh** propose de conserver ou d’abandonner le brouillon. **Logbook** reste en lecture seule.
2. Côté MJ, ouvrir **Summary** avec une demande enregistrée, puis modifier une allocation. Vérifier que **Save changes** remplace l’application tant que la modification n’est pas enregistrée. Après sauvegarde, l’application reste à confirmer. L’export et l’annulation se trouvent dans **Backup and distribution options**.
3. Dans **Maintenance**, retrouver les références et la réparation sous **Backups & restore**, les outils du compendium sous **Compendium**, et le journal PJ sous **Player access**.

## Vérifier le bouton Help

Ouvrir les deux Managers et cliquer sur **Help** dans chaque en-tête. Le Manager DM doit ouvrir le tuto MJ sur GitHub, et le Manager PC le tuto PJ. Chaque tuto s’affiche dans un nouvel onglet.

## Vérifier le cycle de distribution

1. Côté PJ, dans **XP / TP**, cocher les cases dans la liste. Vérifier le total et l’aperçu dans **Selected entries**. Essayer une rune liée et un style de combat. Utiliser **Save requests** pour transmettre les choix.
2. Côté MJ, sélectionner le personnage dans **Character → Summary**. Si la distribution permet une augmentation, cocher une caractéristique sous **Spend characteristic ticks**, vérifier le coût et le solde, puis appliquer. Un tick de saison peut compléter le solde requis sur ce même cycle.
3. Ouvrir **Maintenance** à côté de **Character** pour retrouver le dossier du personnage, les sauvegardes et les accès au journal PJ.

Pour installer ou mettre à jour le module depuis le Bazaar de The Forge, utiliser le [manifeste de la version stable](https://github.com/FranckyGtH/rq-compagnon-manager/releases/latest/download/module.json).
