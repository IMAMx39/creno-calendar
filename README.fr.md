<p align="center">
    <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
        <img src="docs/images/logo.svg" alt="Creno" width="260">
    </picture>
</p>

# Creno Calendar

[English](README.md) · **Français**

**Le calendrier fait pour Symfony : vues mois, semaine et jour, planning du personnel, avec un glisser-déposer enregistré par
vos contrôleurs.**

Vous écrivez du PHP et du Twig. Pas de JavaScript, pas d'étape de build, pas de table à créer.

[![Version](https://img.shields.io/packagist/v/imamx95/creno-calendar.svg)](https://packagist.org/packages/imamx95/creno-calendar)
[![PHP](https://img.shields.io/packagist/dependency-v/imamx95/creno-calendar/php.svg)](https://packagist.org/packages/imamx95/creno-calendar)
[![Licence](https://img.shields.io/packagist/l/imamx95/creno-calendar.svg)](LICENSE)
[![CI](https://github.com/IMAMx39/creno-calendar/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/IMAMx39/creno-calendar/actions/workflows/ci.yml)

**[Démo en ligne : creno-lab.imamdev.fr](https://creno-lab.imamdev.fr/)** · [Documentation](#sommaire) · [Changelog](CHANGELOG.md)

<picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/week.png">
    <img src="docs/images/demo.gif" alt="Vue semaine d'un planning de salles : une réservation est déplacée vers un autre jour, une autre est refusée et revient à sa place avec un message, puis un créneau est tracé et un formulaire crée une réservation" width="800">
</picture>

```php
#[Route('/bookings/{id}/move', name: 'booking_move', methods: ['POST'])]
public function move(Booking $booking, EventChange $change): Response
{
    if ($this->isRoomTaken($booking, $change->start, $change->end)) {
        return $this->rejectChange('Cette salle est déjà prise.'); // l'événement revient à sa place
    }
    // enregistrer $change->start et $change->end

    return $this->acceptChange();
}
```

> **État : 0.6.** Creno est testé, mais jeune : l'API peut encore changer avant la 1.0. Les changements sont dans le
> [CHANGELOG](CHANGELOG.md) (en anglais).

## Sommaire

- [Votre premier calendrier](#votre-premier-calendrier)
- [Avec un assistant de code](#avec-un-assistant-de-code)
- [Pourquoi Creno ?](#pourquoi-creno-)
- [Prérequis](#prérequis) et [installation sans Flex](#installation-sans-flex)
- [Un exemple complet avec Doctrine](#un-exemple-complet-avec-doctrine)
- [Les événements](#les-événements)
- [Déplacer un événement](#déplacer-un-événement)
- [Créer et ouvrir un événement](#créer-et-ouvrir-un-événement)
- [Salles, personnes, véhicules](#salles-personnes-véhicules)
- [Le planning du personnel](#le-planning-du-personnel)
- [Les événements répétés](#les-événements-répétés)
- [Le temps réel](#le-temps-réel)
- [iCalendar : Google Agenda, Outlook, Calendrier d'Apple](#icalendar--google-agenda-outlook-calendrier-dapple)
- [Les journées entières](#les-journées-entières)
- [Les fuseaux horaires](#les-fuseaux-horaires)
- [La sécurité](#la-sécurité)
- [Clavier, tactile et lecteurs d'écran](#clavier-tactile-et-lecteurs-décran)
- [Les événements JavaScript](#les-événements-javascript)
- [Turbo, Live Components et Bip](#turbo-live-components-et-bip)
- [Configuration](#configuration)
- [Changer l'apparence](#changer-lapparence)
- [Traduction](#traduction)
- [Nombre d'événements](#nombre-dévénements)
- [Contribuer](#contribuer)

## Votre premier calendrier

Il faut une application Symfony avec AssetMapper, comme celle que crée `symfony new mon_app --webapp`.

**1.** Installez le bundle. Symfony Flex l'active et enregistre son contrôleur Stimulus :

```bash
composer require imamx95/creno-calendar
```

**2.** Créez un contrôleur avec une page et les événements à afficher :

```php
// src/Controller/PlanningController.php
namespace App\Controller;

use Imamx95\Creno\Calendar\CalendarRange;
use Imamx95\Creno\Calendar\Event;
use Imamx95\Creno\Controller\CalendarTrait;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final class PlanningController extends AbstractController
{
    use CalendarTrait;

    #[Route('/planning', name: 'planning')]
    public function index(): Response
    {
        return $this->render('planning/index.html.twig');
    }

    #[Route('/planning/events', name: 'planning_events')]
    public function events(CalendarRange $range): Response
    {
        return $this->calendarEvents([
            Event::create(1, 'Réunion', new \DateTimeImmutable('today 10:00'), new \DateTimeImmutable('today 11:30')),
            Event::allDay(2, 'Vacances', new \DateTimeImmutable('tomorrow'), new \DateTimeImmutable('+3 days'))->color('green'),
        ]);
    }
}
```

**3.** Affichez le calendrier dans le gabarit :

```twig
{# templates/planning/index.html.twig #}
{% extends 'base.html.twig' %}

{% block body %}
    {{ creno_calendar(events: path('planning_events')) }}
{% endblock %}
```

Ouvrez `/planning` : le calendrier affiche vos deux événements. Pour les lire dans votre base, les déplacer et en créer,
suivez l'[exemple complet](#un-exemple-complet-avec-doctrine).

## Avec un assistant de code

Ce dépôt contient un skill, un guide que les assistants comme Claude Code lisent tout seuls. Ils installent alors Creno étape par
étape et évitent les erreurs courantes. À la racine de votre application :

```bash
npx skills add IMAMx39/creno-calendar
```

La commande demande quel assistant vous utilisez. Sans Node.js, pour Claude Code :

```bash
curl -fsSL --create-dirs -o ".claude/skills/creno-calendar/#1" \
  "https://raw.githubusercontent.com/IMAMx39/creno-calendar/main/skills/creno-calendar/{SKILL.md,references/conflicts.md}"
```

Demandez ensuite, par exemple : « Ajoute un planning de nos salles de réunion à cette application. » Pour obtenir une
version plus récente du skill, relancez la même commande.

## Pourquoi Creno ?

- **Un déplacement est enregistré par PHP, et PHP peut le refuser.** Les nouvelles dates sont un argument de votre
  contrôleur. Un refus remet l'événement à sa place et affiche votre message.
- **Aucun JavaScript à écrire.** Un appel Twig, des modules ES natifs, et Stimulus pour seule dépendance JavaScript.
- **Vos entités restent les vôtres.** Aucune table, aucune interface, aucun formulaire et aucun système de droits imposés.
  Doctrine est facultatif.
- **Une colonne par salle ou par personne**, gratuitement. Changer un événement de colonne change sa salle.
- **Un planning du personnel** : une ligne par personne, une colonne par jour, et en haut les missions que personne n'a encore.
- **Des événements répétés**, avec les règles d'iCalendar. Un déplacement demande : cet événement seulement, ou toute la
  série ?
- **Des dates fiables.** Le fuseau du navigateur ne change jamais un événement. Les changements d'heure et les journées
  entières sont testés.
- **Clavier et tactile compris**, quatre thèmes, modes clair et sombre, thèmes Bootstrap 5.3 et Tailwind CSS 4, 7 langues.

| | Creno | FullCalendar avec [`tattali/calendar-bundle`](https://github.com/tattali/CalendarBundle) | [`jean-sebastien-christophe/ux-calendar-bundle`](https://github.com/JsD3v/ux-calendar-bundle) | [`survos/ux-calendar-bundle`](https://github.com/survos/ux-calendar-bundle) |
|---|---|---|---|---|
| Calendrier | Le sien | [FullCalendar](https://fullcalendar.io/) | Le sien | FullCalendar |
| JavaScript à écrire | Aucun | La mise en place de FullCalendar | Aucun | Un second importmap |
| Glisser-déposer | Oui : jour, heure, durée, salle | Oui, avec FullCalendar | Jour et heure, en option. La plupart des écrans tactiles non pris en charge | Non documenté |
| Enregistrer ou refuser un déplacement | Votre contrôleur : argument `EventChange`, `rejectChange()` | Vous écrivez la requête et le contrôleur | Enregistré par le bundle, limité par ses réglages de sécurité | Non documenté |
| Vos données | Tout objet, converti en `Event` | Tout objet, converti en `Event` | Son entité Doctrine, ou la vôtre avec son interface | Flux JSON ou iCal |
| Doctrine | Facultatif | Facultatif | Obligatoire | Pas nécessaire |
| Formulaires, droits et EasyAdmin prêts à l'emploi | Non, c'est le rôle de vos contrôleurs | Non | **Oui** | Non |
| Une colonne ou une ligne par salle ou par personne | **Oui** | Avec FullCalendar Premium (à partir de 480 $) | Non documenté | Non documenté |
| Événements répétés | Oui, avec `rlanvin/php-rrule` | Oui, avec FullCalendar | Non documenté | Non documenté |
| Vue liste | **Oui** | **Oui**, avec FullCalendar | Non documenté | Non documenté |
| Flux iCal | **Oui**, export et affichage en lecture seule | Oui, avec un plugin de FullCalendar | **Oui**, dans les deux sens | **Oui** |
| Mise à jour en temps réel | **Oui**, avec Mercure | Non documenté | **Oui**, avec Mercure | Non documenté |
| Symfony et PHP | 7.4 LTS ou 8.2+, PHP 8.2+ | 7 avec PHP 8.2+, 8 avec PHP 8.4+ | 8, PHP 8.4+ | 8.1+, PHP 8.5+ |

<sub>Vérifié en décembre 2026 dans le README et la documentation de chaque projet, sur Packagist et sur fullcalendar.io.
« Non documenté » veut dire que nous ne l'avons pas trouvé, pas que c'est impossible. Une erreur ?
[Ouvrez une issue](https://github.com/IMAMx39/creno-calendar/issues).</sub>

**Choisissez autre chose si :**

- il vous faut une synchronisation dans les deux sens avec Google Agenda, l'impression, une frise heure par heure, ou des
  composants React, Vue ou Angular : FullCalendar fait bien plus que Creno ;
- vous voulez un gestionnaire d'événements prêt à l'emploi, avec son entité, ses formulaires, EasyAdmin, iCal et le temps
  réel : regardez
  `jean-sebastien-christophe/ux-calendar-bundle`.

## Prérequis

| | Version |
|---|---|
| PHP | 8.2 ou plus (8.4.1 ou plus avec Symfony 8) |
| Symfony | 7.4 LTS ou 8.2+ |
| Symfony UX | StimulusBundle 2.20 ou plus, ou 3.x |
| Assets | AssetMapper |
| Turbo | facultatif (`symfony/ux-turbo`), pour ouvrir les formulaires dans une fenêtre |

### Installation sans Flex

Activez le bundle et son contrôleur Stimulus à la main :

```php
// config/bundles.php
return [
    // …
    Imamx95\Creno\CrenoBundle::class => ['all' => true],
];
```

```json
// assets/controllers.json
{
    "controllers": {
        "@imamx95/creno-calendar": {
            "calendar": {
                "enabled": true,
                "fetch": "eager",
                "autoimport": { "@imamx95/creno-calendar/styles/creno.css": true }
            }
        }
    },
    "entrypoints": []
}
```

## Un exemple complet avec Doctrine

Un planning où l'on lit, déplace, crée et modifie des réservations, et où deux réservations ne peuvent pas se chevaucher.
Il utilise ce qu'installe `symfony new --webapp` : Doctrine, les formulaires et Turbo.

**L'entité.** Rien n'y est propre à Creno :

```php
// src/Entity/Booking.php
namespace App\Entity;

use App\Repository\BookingRepository;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Validator\Constraints as Assert;

#[ORM\Entity(repositoryClass: BookingRepository::class)]
class Booking
{
    #[ORM\Id, ORM\GeneratedValue, ORM\Column]
    public ?int $id = null;

    #[ORM\Column(length: 80)]
    #[Assert\NotBlank]
    #[Assert\Length(max: 80)]
    public ?string $title = null;

    #[ORM\Column]
    #[Assert\NotNull]
    public ?\DateTimeImmutable $startsAt = null;

    #[ORM\Column]
    #[Assert\NotNull]
    #[Assert\GreaterThan(propertyPath: 'startsAt')]
    public ?\DateTimeImmutable $endsAt = null;
}
```

**Le repository.** La fin d'une période est toujours exclue : une réservation qui finit à 10 h n'en chevauche pas une qui
commence à 10 h.

```php
// src/Repository/BookingRepository.php
namespace App\Repository;

use App\Entity\Booking;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<Booking>
 */
class BookingRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Booking::class);
    }

    /**
     * @return list<Booking>
     */
    public function findBetween(\DateTimeImmutable $start, \DateTimeImmutable $end): array
    {
        return $this->createQueryBuilder('b')
            ->where('b.startsAt < :end AND b.endsAt > :start')
            ->setParameter('start', $start)
            ->setParameter('end', $end)
            ->getQuery()
            ->getResult();
    }

    public function isTaken(\DateTimeImmutable $start, \DateTimeImmutable $end, Booking $except): bool
    {
        foreach ($this->findBetween($start, $end) as $booking) {
            if ($booking !== $except) {
                return true;
            }
        }

        return false;
    }
}
```

Créez la table :

```bash
php bin/console make:migration
php bin/console doctrine:migrations:migrate
```

**Le contrôleur :**

```php
// src/Controller/PlanningController.php
namespace App\Controller;

use App\Entity\Booking;
use App\Repository\BookingRepository;
use Doctrine\ORM\EntityManagerInterface;
use Imamx95\Creno\Calendar\CalendarRange;
use Imamx95\Creno\Calendar\Event;
use Imamx95\Creno\Calendar\EventChange;
use Imamx95\Creno\Controller\CalendarTrait;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\Form\Extension\Core\Type\DateTimeType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\Form\FormError;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final class PlanningController extends AbstractController
{
    use CalendarTrait;

    public function __construct(
        private readonly BookingRepository $bookings,
        private readonly EntityManagerInterface $entityManager,
    ) {
    }

    #[Route('/planning', name: 'planning')]
    public function index(): Response
    {
        return $this->render('planning/index.html.twig');
    }

    #[Route('/planning/events', name: 'planning_events')]
    public function events(CalendarRange $range): Response
    {
        return $this->calendarEvents(array_map(
            fn (Booking $booking): Event => Event::create($booking->id, $booking->title, $booking->startsAt, $booking->endsAt)
                ->url($this->generateUrl('planning_edit', ['id' => $booking->id]))
                ->movable($this->generateUrl('planning_move', ['id' => $booking->id])),
            $this->bookings->findBetween($range->start, $range->end),
        ));
    }

    #[Route('/planning/{id}/move', name: 'planning_move', methods: ['POST'])]
    public function move(Booking $booking, EventChange $change): Response
    {
        if ($this->bookings->isTaken($change->start, $change->end, except: $booking)) {
            return $this->rejectChange('Ce créneau est déjà pris.');
        }

        $booking->startsAt = $change->start;
        $booking->endsAt = $change->end;
        $this->entityManager->flush();

        return $this->acceptChange();
    }

    #[Route('/planning/new', name: 'planning_new')]
    public function new(CalendarRange $range, Request $request): Response
    {
        $booking = new Booking();
        $booking->startsAt = $range->start;
        $booking->endsAt = $range->end;

        return $this->form($booking, $request);
    }

    #[Route('/planning/{id<\d+>}', name: 'planning_edit')]
    public function edit(Booking $booking, Request $request): Response
    {
        return $this->form($booking, $request);
    }

    private function form(Booking $booking, Request $request): Response
    {
        $form = $this->createFormBuilder($booking)
            ->add('title', TextType::class)
            ->add('startsAt', DateTimeType::class, ['input' => 'datetime_immutable'])
            ->add('endsAt', DateTimeType::class, ['input' => 'datetime_immutable'])
            ->getForm();
        $form->handleRequest($request);

        if ($form->isSubmitted() && $form->isValid()) {
            if (!$this->bookings->isTaken($booking->startsAt, $booking->endsAt, except: $booking)) {
                $this->entityManager->persist($booking);
                $this->entityManager->flush();

                return $this->redirectToRoute('planning', status: Response::HTTP_SEE_OTHER);
            }
            $form->addError(new FormError('Ce créneau est déjà pris.'));
        }

        return $this->render('planning/form.html.twig', ['form' => $form]);
    }
}
```

**Les gabarits.** Le formulaire s'ouvre dans une fenêtre de la page : Creno l'ouvre quand le formulaire est chargé, et la
ferme une fois le formulaire enregistré.

```twig
{# templates/planning/index.html.twig #}
{% extends 'base.html.twig' %}

{% block body %}
    {{ creno_calendar(
        events: path('planning_events'),
        create_url: path('planning_new'),
        view: 'week',
        frame: 'booking'
    ) }}

    <dialog aria-label="Réservation">
        <form method="dialog"><button>Fermer</button></form>
        <turbo-frame id="booking"></turbo-frame>
    </dialog>
{% endblock %}
```

```twig
{# templates/planning/form.html.twig #}
{% extends 'base.html.twig' %}

{% block body %}
    {# "_top" : si le formulaire est ouvert en pleine page, la réponse remplace la page #}
    <turbo-frame id="booking" {{ app.request.headers.has('Turbo-Frame') ? '' : 'target="_top"'|raw }}>
        {# L'action est obligatoire : dans une fenêtre, l'adresse de la page est celle du calendrier #}
        {{ form_start(form, {action: app.request.requestUri}) }}
            {{ form_widget(form) }}
            <button>Enregistrer</button>
        {{ form_end(form) }}
    </turbo-frame>
{% endblock %}
```

Le planning est complet.

## Les événements

`Event` est un objet immuable : chaque méthode en renvoie un nouveau.

```php
Event::create($booking->id, 'Réunion', $start, $end)    // la fin est exclue
    ->description('Salle 3, avec Alice')                // affichée s'il y a la place, et dans l'infobulle
    ->color('green')                                    // nom CSS, ou code comme "#0891b2"
    ->url('/bookings/42')                               // page ouverte par un clic
    ->movable('/bookings/42/move');                     // adresse qui reçoit les nouvelles dates

Event::allDay('holidays', 'Vacances', $firstDay, $lastDay); // le dernier jour est inclus
```

- `calendarEvents()` accepte n'importe quel itérable d'événements.
- `CalendarRange` contient la période affichée : `$range->start` et `$range->end`, exclue. Prenez les événements qui la
  chevauchent, avec `début < :end AND fin > :start`, et pas seulement ceux qui y commencent.
- Les textes restent du texte : du HTML dans un titre n'est pas interprété.
- `description()`, `color()`, `url()` et `movable()` acceptent `null`, pratique pour une condition :
  `->movable($this->isGranted('EDIT', $booking) ? $url : null)`.

Dans la vue mois, un jour montre ses premiers événements, puis « +2 autres ». Ce lien ouvre une petite fenêtre avec tous les
événements du jour, sans quitter le mois :

<img src="docs/images/day-window.png" alt="Vue mois avec une petite fenêtre sur le 10 décembre : ses cinq événements, avec leurs heures et leurs salles" width="640">

## Déplacer un événement

Seuls les événements qui ont `movable()` se déplacent. Les nouvelles dates partent vers son adresse en POST, et
`EventChange` les lit :

| | |
|---|---|
| `$change->start` | Nouveau début |
| `$change->end` | Nouvelle fin, exclue. Égale au début pour un événement sans durée |
| `$change->allDay` | Si l'événement dure maintenant toute la journée |
| `$change->lastDay()` | Dernier jour d'une journée entière, inclus |

- **Accepter** : `return $this->acceptChange();`. Les événements sont ensuite rechargés : le calendrier montre ce qui a
  vraiment été enregistré.
- **Refuser** : `return $this->rejectChange('Votre message');`. L'événement revient à sa place. Le message peut être un
  `TranslatableMessage`.

> **L'action doit renvoyer l'une de ces deux réponses.** Une redirection ou une page HTML compte comme un échec, car c'est
> souvent la page de connexion d'une session expirée. La console du navigateur dit alors quoi changer. Une réponse Turbo
> Stream est aussi acceptée, pour mettre à jour une autre partie de la page.

Dans la vue mois, un événement change de jour et garde son heure. Dans les vues semaine et jour, il suit le pas de
[`snap`](#configuration).

## Créer et ouvrir un événement

Avec `create_url`, un clic sur une place vide, un créneau tracé à la souris et le bouton « Nouveau » ouvrent votre page. Le
créneau choisi est dans l'URL, et `CalendarRange` le lit. `$range->allDay` vaut `true` si des jours entiers ont été
choisis, comme dans la vue mois.

```php
#[Route('/planning/new', name: 'planning_new')]
public function new(?CalendarRange $range): Response // null si la page est ouverte sans créneau
```

**Dans une fenêtre ou ailleurs dans la page.** Avec l'option `frame`, les formulaires et les événements s'ouvrent dans le
[Turbo Frame](https://turbo.hotwired.dev/handbook/frames) qui a cet id. S'il est dans un `<dialog>`, Creno ouvre et ferme la
fenêtre. Celles de [Bip](https://github.com/IMAMx39/bip) marchent aussi :

```twig
<twig:Bip:Dialog id="booking-dialog" title="Réservation">
    <turbo-frame id="booking"></turbo-frame>
</twig:Bip:Dialog>
```

**En pleine page.** Sans `frame`, les pages s'ouvrent normalement, même sans Turbo. Après l'enregistrement, le calendrier
revient à sa vue de départ : c'est pourquoi `frame` est plus confortable.

Bon à savoir :

- Tout formulaire enregistré dans le cadre ferme la fenêtre. Pour un formulaire en plusieurs étapes, utilisez une page.
- Si la réponse ne contient pas le cadre, comme une page de connexion, elle s'ouvre en pleine page.

## Salles, personnes, véhicules

![Vue jour avec une colonne par salle](docs/images/resources.png)

Creno les appelle des ressources. Donnez-les au calendrier, et la vue jour affiche une colonne pour chacune :

```twig
{{ creno_calendar(events: path('planning_events'), create_url: path('planning_new'), view: 'day', resources: rooms) }}
```

```php
// Dans le contrôleur de cette page : tout objet peut devenir une ressource
'rooms' => array_map(
    fn (Room $room): CalendarResource => CalendarResource::create($room->id, $room->name)->color($room->color),
    $this->rooms->findAll(),
),

// Dans la liste des événements
Event::create($booking->id, $booking->title, $booking->startsAt, $booking->endsAt)
    ->resource($booking->room->id)
```

Quand un événement change de colonne, ou quand un nouveau est tracé dans une colonne, `$change->resource` et
`$range->resource` contiennent l'id de la ressource, sous forme de chaîne :

```php
$room = null === $change->resource ? null : $this->rooms->find($change->resource);
if (null === $room || !$this->isGranted('BOOK', $room)) {
    return $this->rejectChange('Vous ne pouvez pas réserver cette salle.');
}
$booking->room = $room;
```

> **Vérifiez cet id.** Il vient du navigateur, et Creno ne sait pas quelles salles l'utilisateur peut réserver.

- Les événements prennent la couleur de leur ressource, sauf s'ils ont la leur.
- Un événement a une seule ressource au plus. Une réunion dans deux salles, ce sont deux événements.
- Les événements sans ressource sont dans une dernière colonne, affichée seulement s'il y en a.
- Dans les vues mois et semaine, le nom de la ressource suit le titre de l'événement.
- Un bouton « Ressources » montre ou cache des ressources, dans toutes les vues. Pour l'appeler « Salles », changez le texte
  [`creno.resources`](#traduction).
- Avec beaucoup de ressources, le calendrier défile sur le côté. Les noms et les heures restent visibles.
- Une colonne s'élargit quand plusieurs de ses événements sont en même temps, pour que chacun reste lisible.

## Le planning du personnel

![Une ligne par personne, une colonne par jour, et les missions à pourvoir en haut](docs/images/planning.png)

Qui travaille où cette semaine ? La vue `planning` montre une ligne par [ressource](#salles-personnes-véhicules) et une colonne
par jour. Elle n'est pas proposée par défaut, et demande l'option `resources` :

```twig
{{ creno_calendar(
    events: path('missions'),
    create_url: path('mission_new'),
    views: ['planning'],
    view: 'planning',
    default_duration: 480,
    resources: workers
) }}
```

```php
// Dans le contrôleur de cette page : la description est la deuxième ligne, sous le nom
'workers' => array_map(
    fn (Worker $worker): CalendarResource => CalendarResource::create($worker->id, $worker->name)->description($worker->job),
    $this->workers->findAll(),
),

// Dans la liste des événements : sans ressource, la mission est dans la ligne « À pourvoir »
Event::create($mission->id, $mission->client, $mission->startsAt, $mission->endsAt)
    ->resource($mission->worker?->id)
    ->movable($this->generateUrl('mission_move', ['id' => $mission->id]))
```

Un événement peut passer à une autre personne, à un autre jour, ou les deux. Il garde ses heures. Remis dans la ligne
« À pourvoir », il n'a plus personne, et `$change->resource` vaut `null` :

```php
#[Route('/missions/{id}/move', name: 'mission_move', methods: ['POST'])]
#[IsGranted('EDIT', subject: 'mission')]
public function move(Mission $mission, EventChange $change, EntityManagerInterface $em): Response
{
    $worker = null === $change->resource ? null : $this->workers->find($change->resource);
    if (null !== $change->resource && null === $worker) {
        return $this->rejectChange("Cette personne n'existe pas.");
    }
    if (null !== $worker && !$this->rules->canWork($worker, $change->start, $change->end)) {
        return $this->rejectChange(sprintf("%s n'est pas disponible.", $worker->name));
    }

    $mission->worker = $worker;
    $mission->startsAt = $change->start;
    $mission->endsAt = $change->end;
    $em->flush();

    return $this->acceptChange();
}
```

> **Les règles sont les vôtres.** Creno ne cherche ni deux missions en même temps, ni les congés, ni les métiers, ni les heures de
> repos : `$this->rules` est une classe de votre application. Utilisez-la aussi pour le formulaire.

- **Plusieurs jours aux mêmes heures font un seul événement.** Du lundi 8 h au jeudi 16 h, l'événement est sur quatre jours et
  affiche « 08:00 – 16:00 ».
- **Une nuit reste au jour où elle commence.** Le dernier jour ne compte pas quand l'événement finit à la même heure qu'il
  commence, ou plus tôt : de 21 h à 5 h, c'est un jour. Pour la même raison, du lundi 14 h au mercredi 12 h est affiché sur deux
  jours.
- Tirez la fin d'un événement pour ajouter ou retirer des jours.
- Avec `create_url`, un clic dans une case vide, ou un tracé sur plusieurs, ouvre le formulaire avec la personne et les jours.
  L'événement commence à `scroll_time` et dure `default_duration` : avec 480 minutes, de 8 h à 16 h.
- Les noms, les jours et la ligne « À pourvoir » restent visibles quand le calendrier défile.
- Dans les autres vues aussi, les événements sans personne indiquent « À pourvoir ».
- Les événements d'une personne absente de `resources` sont dans une ligne « Autres ressources », seulement s'il y en a.
- Pour changer ces noms, traduisez [`creno.resources.unassigned` et `creno.resources.other`](#traduction).

### Qui travaille à quelle heure

![Vue jour d'une équipe : une colonne par personne, les missions à leurs heures, et deux missions à pourvoir côte à côte](docs/images/staff-day.png)

La vue jour répond à cette question, avec une colonne par personne. Par défaut, un événement de 24 heures ou plus est en haut des
vues semaine et jour, avec les journées entières. Pour des missions, mettez `daily_hours` : du lundi 8 h au jeudi 16 h,
l'événement est dans la grille chaque jour de 8 h à 16 h.

```twig
{{ creno_calendar(events: path('missions'), views: ['planning', 'day'], view: 'planning', daily_hours: true, resources: workers) }}
```

- L'événement reste unique : déplacer un de ses jours, ou la fin de l'un d'eux, les change tous.
- La vue liste et la fenêtre d'un jour du mois affichent les mêmes heures.
- Pour tous les calendriers, mettez `daily_hours: true` dans la [configuration](#configuration).

## Les événements répétés

Ils demandent un paquet de plus, qui calcule les dates :

```bash
composer require rlanvin/php-rrule
```

L'événement est la première occurrence. Sa règle est celle d'iCalendar, et la période dit à Creno quelles occurrences
envoyer :

```php
$event = Event::create($booking->id, "Réunion d'équipe", $booking->startsAt, $booking->endsAt)
    ->repeat('FREQ=WEEKLY;BYDAY=MO', except: ['2026-12-28']);

return $this->calendarEvents([$event], $range); // $range est obligatoire ici
```

| Règle | |
|---|---|
| `FREQ=DAILY;COUNT=5` | Cinq jours de suite |
| `FREQ=WEEKLY;BYDAY=MO,TH;UNTIL=20270630` | Chaque lundi et jeudi, jusqu'au 30 juin inclus |
| `FREQ=WEEKLY;INTERVAL=2` | Toutes les deux semaines |
| `FREQ=MONTHLY;BYDAY=-1FR` | Le dernier vendredi du mois |

Donnez un jour à `UNTIL`, sans heure : avec `UNTIL=20270630T090000`, une série déplacée de 9 h à 10 h perd sa dernière date.
`INTERVAL` ne peut pas dépasser 1000, ni `COUNT` 10000.

Une réunion à 9 h reste à 9 h quand l'heure change. `repeat(null)` donne un événement ordinaire.

**Charger.** Une série commencée l'an dernier a des occurrences cette semaine : la requête doit la trouver aussi. Avec une
colonne `rule` (texte, qui accepte `null`) et une colonne `exceptions` (JSON) dans votre entité :

```php
->where('b.startsAt < :end AND (b.endsAt > :start OR b.rule IS NOT NULL)')
```

**Déplacer.** Creno demande à l'utilisateur s'il déplace cet événement seulement ou toute la série, et `$change->occurrence`
vous le dit :

```php
if (null !== $change->occurrence) {
    // Cet événement seulement : la série saute ce jour, et une nouvelle réservation prend les nouvelles dates
    $booking->exceptions = [...$booking->exceptions, $change->occurrence->format('Y-m-d')];
    $single = new Booking();
    $single->title = $booking->title;
    $this->entityManager->persist($single);
    $booking = $single;
}
// Sinon, ce sont les nouvelles dates de la série elle-même : rien d'autre à faire
$booking->startsAt = $change->start;
$booking->endsAt = $change->end;
$this->entityManager->flush();
```

- Le début de l'événement doit suivre la règle : un lundi pour `BYDAY=MO`.
- Un événement se répète une fois par jour au plus : `FREQ=HOURLY` est refusé.
- Toute la série peut changer d'heure, de durée ou de ressource, mais pas de jour : ce serait une autre règle. Faites-le dans
  votre formulaire.
- La page de l'événement reçoit le jour cliqué : `/bookings/42?occurrence=2026-12-28`.
- Creno calcule seulement les occurrences qu'il affiche. Une vérification comme « cette salle est déjà prise » doit chercher
  elle-même les occurrences de la série, avec le même paquet.

## Le temps réel

Quand plusieurs personnes utilisent le même calendrier, chacune peut voir les changements des autres sans recharger la page.
C'est facultatif, et il faut un serveur [Mercure](https://symfony.com/doc/current/mercure.html) :

```bash
composer require symfony/mercure-bundle
```

Donnez l'adresse du serveur au calendrier. `planning` est un nom de votre choix :

```twig
{{ creno_calendar(events: path('planning_events'), refresh_url: mercure('planning')) }}
```

Envoyez ensuite un signal chaque fois que votre application enregistre un changement : après un déplacement, mais aussi dans
vos formulaires et vos commandes.

```php
use Symfony\Component\Mercure\HubInterface;
use Symfony\Component\Mercure\Update;

#[Route('/bookings/{id}/move', name: 'booking_move', methods: ['POST'])]
public function move(Booking $booking, EventChange $change, EntityManagerInterface $em, HubInterface $hub): Response
{
    // … vérifier et enregistrer, comme avant
    $em->flush();
    $hub->publish(new Update('planning', 'refresh'));

    return $this->acceptChange();
}
```

- **Le signal ne contient aucune donnée.** Creno ignore son contenu et redemande les événements à votre action `events` :
  chacun reçoit seulement ce qu'il a le droit de voir. Ne donnez pas de `type` au message, le calendrier ne l'entendrait pas.
- **Un déplacement en cours n'est pas interrompu** : les nouveaux événements apparaissent à la fin. Si deux personnes
  déplacent le même événement, votre contrôleur reçoit les deux changements, l'un après l'autre.
- Si le serveur Mercure refuse les visiteurs anonymes (erreur 401 dans la console), faites-lui connaître l'utilisateur :
  `mercure('planning', {subscribe: 'planning'})` ajoute le cookie qu'il attend.
- Après une coupure du réseau, le calendrier se reconnecte et charge ce qu'il a manqué.
- Si le serveur Mercure n'a pas la même adresse que votre application, son réglage `cors_origins` doit contenir l'adresse de
  l'application, et non `*` : le navigateur envoie les cookies, pour les messages privés.

## iCalendar : Google Agenda, Outlook, Calendrier d'Apple

**Montrer vos événements dans une autre application.** `calendarFile()` renvoie les mêmes objets `Event` dans un fichier
`.ics`. Un événement répété garde sa règle, et il n'y a pas de période à donner :

```php
#[Route('/calendar/{calendarToken:user}.ics', name: 'calendar_file', methods: ['GET'])]
public function export(User $user, BookingRepository $bookings): Response
{
    // findFor() est une requête de votre repository : les événements de cet utilisateur, par exemple depuis un an
    $events = array_map(
        fn (Booking $booking) => Event::create($booking->id, $booking->title, $booking->startsAt, $booking->endsAt),
        $bookings->findFor($user, new \DateTimeImmutable('-1 year')),
    );

    return $this->calendarFile($events, name: 'Mes réservations');
}
```

L'utilisateur donne l'adresse complète, `url('calendar_file', {calendarToken: app.user.calendarToken})`, à son application :
« À partir de l'URL » dans Google Agenda, « S'abonner à partir du web » dans Outlook.

- **L'autre application n'est pas connectée à votre site.** C'est l'adresse elle-même qui doit être secrète : un long texte au
  hasard pour chaque utilisateur, comme `bin2hex(random_bytes(32))`, dans une colonne unique. Laissez passer cette adresse dans
  l'`access_control` de votre pare-feu, et permettez à l'utilisateur d'en changer s'il l'a donnée à la mauvaise personne.
- **Ce n'est pas immédiat.** L'autre application décide quand elle relit l'adresse, parfois un jour plus tard. Google et
  Outlook sur le web demandent une adresse accessible depuis internet : cela ne marche pas avec `localhost`.
- Les événements y sont en lecture seule. La couleur et la ressource ne sont pas dans le fichier : ajoutez la salle au titre
  ou à la description si c'est utile.
- Une adresse comme `/bookings/42` devient un lien complet vers votre site.

**Montrer un autre agenda dans le vôtre.** Il faut un paquet de plus, qui lit les fichiers :

```bash
composer require sabre/vobject
```

```php
use Imamx95\Creno\Calendar\IcalReader;

public function events(CalendarRange $range, IcalReader $reader, HttpClientInterface $client, CacheInterface $cache): Response
{
    $content = $cache->get('holidays_ics', function (ItemInterface $item) use ($client): string {
        $item->expiresAfter(3600);

        return $client->request('GET', 'https://example.com/holidays.ics')->getContent();
    });

    return $this->calendarEvents($reader->read($content, $range));
}
```

- **Creno ne télécharge et n'enregistre rien.** Gardez le fichier en cache, comme ci-dessus : le calendrier demande les
  événements à chaque changement de période. Si le fichier ne peut pas être téléchargé, décidez si vos propres événements
  doivent quand même s'afficher.
- **Si vos utilisateurs donnent l'adresse**, quelqu'un peut s'en servir pour atteindre votre réseau interne. Entourez le client
  du `NoPrivateNetworkHttpClient` de Symfony.
- Les événements ne se déplacent pas. Pour changer leur couleur :
  `array_map(fn (Event $event) => $event->color('#0a7'), $events)`.
- Les événements répétés sont pris en charge, avec leurs exceptions. Les événements annulés, ceux qui contiennent une
  erreur et les règles rares comme `FREQ=HOURLY` sont laissés de côté. Les dates ajoutées (`RDATE`) à un événement qui a
aussi une règle sont
  ignorées.
- Un événement sans titre s'affiche « … » : `$reader->read($content, $range, untitled: 'Occupé')` le change.
- Un contenu qui n'est pas un fichier iCalendar, ou qui a trop d'événements, lance une `\InvalidArgumentException`. Si le
  fichier vient de quelqu'un d'autre, limitez aussi la taille que vous téléchargez.

## Les journées entières

Sans rien changer à votre code, un événement déposé sur la ligne « Journée » est enregistré de minuit à minuit : il reste
sur cette ligne. Pour retenir qu'il dure toute la journée, ajoutez un booléen à votre entité et utilisez les deux méthodes
d'`Event` :

```php
// Lecture : Event::allDay() attend le dernier jour, inclus
$event = $booking->allDay
    ? Event::allDay($booking->id, $booking->title, $booking->startsAt, $booking->endsAt->modify('-1 day'))
    : Event::create($booking->id, $booking->title, $booking->startsAt, $booking->endsAt);

// Déplacement : la fin est exclue, minuit après le dernier jour
$booking->startsAt = $change->start;
$booking->endsAt = $change->end;
$booking->allDay = $change->allDay;
```

Ici, la base contient la fin exclue : la même requête trouve tous les événements. Si votre base contient plutôt le dernier
jour, enregistrez `$change->lastDay()` quand `$change->allDay` vaut `true`, donnez ce jour tel quel à `Event::allDay()`, et
adaptez votre requête.

## Les fuseaux horaires

Par défaut, tout utilise le fuseau de PHP et il n'y a rien à faire.

Si vos utilisateurs vivent dans un autre fuseau, par exemple avec un serveur en UTC, indiquez-le une fois :

```yaml
# config/packages/creno.yaml
creno:
    timezone: Europe/Paris
```

Creno convertit alors les dates dans les deux sens : `$range` et `$change` sont dans le fuseau de PHP, prêts pour Doctrine.
Vos formulaires et vos gabarits doivent encore le faire, avec l'option `view_timezone` de `DateTimeType` et le second
argument du filtre Twig `date`.

Le fuseau du navigateur ne sert jamais : tout le monde voit les mêmes heures.

## La sécurité

- **Les droits sont l'affaire de vos contrôleurs.** Un événement sans `movable()` ne bouge pas à l'écran, mais seul votre
  contrôleur le protège vraiment : utilisez aussi `#[IsGranted]` ou `denyAccessUnlessGranted()` dans l'action `move`.
- **Vérifiez `$change->resource`, `$range->resource` et `$change->occurrence`** : ils viennent du navigateur.
- **L'argument `EventChange` protège des requêtes des autres sites (CSRF)**, sans session. Une action qui lit la requête
  elle-même n'est pas protégée : utilisez toujours cet argument.
- Cette protection repose sur l'en-tête `X-Creno`, qu'un autre site ne peut pas envoyer. Si votre configuration CORS
  autorise d'autres origines avec cookies, n'autorisez pas cet en-tête.
- La période demandée est limitée à 366 jours, et ne peut pas être à plus de 100 ans d'aujourd'hui. Les adresses des
  événements doivent être relatives, `http` ou `https`.

## Clavier, tactile et lecteurs d'écran

| | |
|---|---|
| <kbd>Tab</kbd>, <kbd>Entrée</kbd> | Atteindre un événement, l'ouvrir |
| <kbd>Alt</kbd> + flèches | Déplacer l'événement |
| <kbd>Alt</kbd> + <kbd>Maj</kbd> + <kbd>↑</kbd> <kbd>↓</kbd> | Changer sa durée |
| <kbd>Échap</kbd> | Annuler |

Dans le [planning du personnel](#le-planning-du-personnel), <kbd>Alt</kbd> + <kbd>↑</kbd> <kbd>↓</kbd> donne l'événement à une autre
personne, <kbd>Alt</kbd> + <kbd>←</kbd> <kbd>→</kbd> change son jour, et <kbd>Alt</kbd> + <kbd>Maj</kbd> + flèches change son
dernier jour.

Le déplacement est enregistré quand <kbd>Alt</kbd> est relâché, et annoncé aux lecteurs d'écran. Au doigt, appuyez une
demi-seconde sur un événement, puis déplacez-le. Sur petit écran, la vue mois montre des barres de couleur, et toucher un
jour l'ouvre.

## Les événements JavaScript

Vous n'avez pas besoin de JavaScript, mais la page peut écouter le calendrier. Chaque événement s'annule avec
`preventDefault()` :

| Événement | `detail` | Quand |
|---|---|---|
| `creno:select` | `{ start, end, allDay, resource }` | Un créneau a été choisi. Demande `create_url` |
| `creno:event:click` | `{ event }` | Un événement a été cliqué |
| `creno:event:change` | `{ event, start, end, allDay, resource, occurrence }` | Un événement a été déplacé, avant la requête. Annulé, il revient à sa place |

`resource` et `occurrence` sont là seulement si l'événement en a.

Pour recharger les événements, par exemple après un changement fait ailleurs dans la page :

```js
window.dispatchEvent(new CustomEvent('creno:refresh'));
```

## Turbo, Live Components et Bip

Aucun n'est obligatoire.

- **Turbo** : le calendrier marche avec Drive, Frames, Streams et le morphing. Il recharge ses événements après un
  formulaire enregistré, et le bouton « Précédent » du navigateur retrouve la même semaine.
- **Live Components** : le calendrier peut être dans un composant, et reste tel quel quand celui-ci est rendu à nouveau.
- **[Bip](https://github.com/IMAMx39/bip)** : si son conteneur est sur la page, les refus s'affichent en toasts. Sinon, le
  message apparaît au-dessus du calendrier.

## Configuration

Voici les valeurs par défaut :

```yaml
# config/packages/creno.yaml
creno:
    timezone: null              # fuseau des heures affichées ; null = celui de PHP
    views: [month, week, day]   # vues proposées, dans cet ordre ; list et planning peuvent s'ajouter
    view: month                 # vue de départ
    first_day: 1                # 1 = lundi, 7 = dimanche
    weekends: true              # afficher samedi et dimanche
    scroll_time: '08:00'        # heure en haut des vues semaine et jour ; les 24 heures restent accessibles
    snap: 15                    # pas des déplacements, en minutes ; doit diviser 60
    default_duration: 60        # durée d'un événement créé d'un clic, en minutes
    daily_hours: false          # true : un événement de plusieurs jours est dans la grille chaque jour, à ses heures
    theme: null                 # trame, brise, encre, mosaique, bootstrap ou tailwind ; null = apparence par défaut
```

- `list` montre les événements du mois en liste.
- `planning` montre [une ligne par personne](#le-planning-du-personnel), et demande l'option `resources`.

Sauf `timezone` et `theme`, chaque option peut être changée pour un seul calendrier :

```twig
{{ creno_calendar(events: path('planning_events'), views: ['week', 'day'], view: 'week', weekends: false, snap: 30) }}
```

## Changer l'apparence

Le calendrier suit la police de la page et le mode clair ou sombre du système. Pour forcer un mode, mettez
`data-theme="light"` ou `data-theme="dark"` sur `<html>`.

<img src="docs/images/week-dark.png" alt="La même semaine en thème sombre" width="640">

Changez les variables dans votre CSS :

```css
:root {
    --creno-accent: #0f766e;
    --creno-radius: 4px;
    --creno-height: 800px; /* hauteur des vues semaine et jour */
}
```

Ces valeurs s'appliquent aussi au mode sombre. Pour y mettre une autre couleur, changez la variable dans
`@media (prefers-color-scheme: dark)`, et dans `:root[data-theme="dark"]` si vous forcez le mode.

| Variable | Rôle |
|---|---|
| `--creno-accent`, `--creno-accent-contrast` | Couleur principale, et texte posé dessus |
| `--creno-surface`, `--creno-subtle` | Fonds |
| `--creno-text`, `--creno-muted`, `--creno-border`, `--creno-danger` | Textes, lignes et erreurs |
| `--creno-radius`, `--creno-button-radius` | Arrondis |
| `--creno-event-tint` | Force de la couleur dans le fond des événements |
| `--creno-height`, `--creno-hour-height` | Hauteur des vues semaine et jour, et d'une heure |
| `--creno-event-width` | Largeur minimale des événements côte à côte dans la colonne d'une ressource |
| `--creno-font` | Police, si ce n'est pas celle de la page |

### Thèmes

Sans thème, le calendrier garde son apparence par défaut. Quatre autres sont fournis, chacun en clair et en sombre :

| Thème | Nom | Apparence |
|---|---|---|
| Trame | `trame` | Dense et sobre, pour les outils de gestion |
| Brise | `brise` | Aéré, presque sans lignes, pour les agendas peu remplis |
| Encre | `encre` | Noir et blanc, la couleur d'un événement n'est qu'un trait fin |
| Mosaïque | `mosaique` | Chaque jour est une tuile, pour les équipes et les tablettes |

| <img src="docs/images/theme-trame.png" alt="Mois avec le thème Trame" width="400"> | <img src="docs/images/theme-brise.png" alt="Mois avec le thème Brise" width="400"> |
|---|---|
| <img src="docs/images/theme-encre.png" alt="Mois avec le thème Encre" width="400"> | <img src="docs/images/theme-mosaique.png" alt="Mois avec le thème Mosaïque" width="400"> |

Choisissez-en un pour tous les calendriers, puis videz le cache si rien ne change :

```yaml
# config/packages/creno.yaml
creno:
    theme: encre
```

Pour un thème sur certaines pages seulement, n'utilisez pas cette option et importez son fichier CSS dans le JavaScript de ces pages :

```php
// importmap.php
return [
    // …
    '@imamx95/creno-calendar/styles/creno-encre.css' => [
        'path' => '@imamx95/creno-calendar/styles/creno-encre.css',
        'type' => 'css',
    ],
];
```

```js
// assets/app.js
import '@imamx95/creno-calendar/styles/creno-encre.css';
```

Utilisez un seul thème par page, et pas avec celui de Bootstrap ou de Tailwind ci-dessous. Pour l'ajuster, changez les
variables sur `.creno-calendar` et non sur `:root`. Mosaïque en a une de plus : `--creno-board`, la couleur entre les tuiles.

### Thèmes Bootstrap et Tailwind

Ces thèmes reprennent les couleurs, les arrondis et le mode sombre de Bootstrap 5.3 ou de Tailwind CSS 4 :

```yaml
# config/packages/creno.yaml
creno:
    theme: bootstrap # ou tailwind
```

Avec un thème, changez les variables sur `.creno-calendar` et non sur `:root`. Avec Tailwind, déclarez vos propres couleurs
avec `@theme static` : sinon Tailwind retire celles que vos gabarits n'utilisent pas.

## Traduction

L'interface existe en français, anglais, allemand, espagnol, italien, néerlandais et portugais, et suit la langue de la
requête. Il faut `symfony/translation`. Les noms des jours et des mois viennent du navigateur, dans toutes les langues.

> Les textes allemands, espagnols, italiens, néerlandais et portugais n'ont pas encore été relus par une personne dont
> c'est la langue. Les corrections sont les bienvenues.

Pour changer un texte ou ajouter une langue, créez le fichier `translations/creno.<langue>.yaml` avec les clés de
[creno.en.xlf](translations/creno.en.xlf) :

```yaml
# translations/creno.fr.yaml
creno.new: Réserver
```

## Nombre d'événements

Déplacer un événement reste fluide (60 images par seconde) avec 500 événements dans le mois, sur un processeur ralenti
4 fois. Avec 500 événements dans une même semaine, ou 200 dans une journée avec 20 ressources, le calendrier marche
encore, mais il est moins fluide.

## Contribuer

Les bugs, les idées, les traductions et les pull requests sont les bienvenus : voir [CONTRIBUTING.md](CONTRIBUTING.md) (en
anglais). Pour signaler un problème de sécurité, voir [SECURITY.md](SECURITY.md) (en anglais).

## Licence

[Apache 2.0](LICENSE). La version 0.1.0 a été publiée sous licence MIT, et le reste.
