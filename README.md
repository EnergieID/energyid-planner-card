# EnergyID Planner card

A dependency-free Home Assistant dashboard card for EnergyID directive sensors.
It displays the current signal, the planner's description, the next change and
the complete schedule returned by the `energyid.get_directive_schedule` action.

The card detects EnergyID directive entities by their enum device class and the
five directive states (`very_bad_moment` through `very_good_moment`). Older
integration builds that exposed a `directive_id` attribute keep working.

## What the signal means

The planner's provider decides what a signal means for your installation, for
example which consumption a "Very good moment" encourages. Read the planner's
description in EnergyID before you base an automation on the directive sensor.

## HACS installation

Add `https://github.com/EnergieID/energyid-planner-card` as a custom
repository in HACS (type: Dashboard), download "EnergyID Planner card", and
add a dashboard card. HACS registers the JavaScript module resource for you.

## Local installation

1. Copy `energyid-planner-card.js` to `<config>/www/`.
2. Register `/local/energyid-planner-card.js` as a JavaScript module dashboard resource.
3. Add a card and select an EnergyID directive entity, or use:

```yaml
type: custom:energyid-planner-card
entity: sensor.example_energyid_signal
```

Dashboards that still use the v0.1.0 type `custom:energyid-stroomplanner-card`
keep rendering; switch them to `custom:energyid-planner-card` when convenient.

## Example planner dashboard view

```yaml
title: Planner
path: planner
icon: mdi:transmission-tower
cards:
  - type: custom:energyid-planner-card
    entity: sensor.example_energyid_signal
  - type: entities
    title: EnergyID directives
    entities:
      - sensor.example_energyid_signal
```

The card requests the full schedule on demand through the
`energyid.get_directive_schedule` action, which responds with one schedule per
targeted entity. The 96 quarter-hour values are therefore not stored in Home
Assistant's recorder or sent with every state update.
