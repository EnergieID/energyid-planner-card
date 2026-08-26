# EnergyID Stroomplanner card

A dependency-free Home Assistant dashboard card for EnergyID directive sensors.
It displays the current translated signal, actionable advice, the next change and
the complete schedule returned by the `energyid.get_directive_schedule` action.

The card detects EnergyID directive entities by their enum device class and the
five directive states (`very_bad_moment` through `very_good_moment`). Older
integration builds that exposed a `directive_id` attribute keep working.

## Local installation

1. Copy `stroomplanner-card.js` to `<config>/www/`.
2. Register `/local/stroomplanner-card.js` as a JavaScript module dashboard resource.
3. Add a card and select an EnergyID directive entity, or use:

```yaml
type: custom:energyid-stroomplanner-card
entity: sensor.example_energyid_signal
```

## Example "Stroomplanner" dashboard view

```yaml
title: Stroomplanner
path: stroomplanner
icon: mdi:transmission-tower
cards:
  - type: custom:energyid-stroomplanner-card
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
