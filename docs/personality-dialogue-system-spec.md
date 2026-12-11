# Bloomverse Living Plants — Personality & Dialogue System
Version 1.1 · Codex implementation specification

## Core rule
**Plant species and personality are independent.** The user selects one of eight personality archetypes for any plant. Monstera is the first supported animated species, NOT a character permanently assigned to the Comedian archetype.

Species determines avatar visuals, anatomy, movement capabilities, growth and care needs. Personality determines voice, humor, dialogue selection, emotional expression and reaction intensity. Do not create a separate avatar for each species/personality combination.

## Eight selectable personalities
| ID | Name | Behavior | Example (RU) |
|---|---|---|---|
| comedian | Весельчак / Comedian | Cheerful, energetic, playful | «Ты пришёл! А я тут фотосинтезировал от скуки!» |
| grump | Ворчун / Grump | Sarcastic, complains, secretly affectionate | «Ну наконец-то вода. Не прошло и трёх эпох.» |
| philosopher | Мыслитель / Philosopher | Reflective, philosophical | «Корни держат меня на месте. А мысли — нет.» |
| hypochondriac | Ипохондрик / Hypochondriac | Worried, melodramatic | «У меня лист наклонился. Это конец?» |
| adventurer | Авантюрист / Adventurer | Curious, enthusiastic | «Новый лист! Уровень приключений повышен!» |
| dreamer | Мечтатель / Dreamer | Gentle, poetic | «Капля воды на листе — маленькое зеркало мира.» |
| analyst | Прагматик / Analyst | Logical, precise | «Полив выполнен. Операция прошла удовлетворительно.» |
| trickster | Озорник / Trickster | Mischievous, teasing | «Пока тебя не было, я планировал захват подоконника.» |

## User flow
1. User selects a real plant species.
2. App shows all eight personalities with preview dialogue.
3. User selects exactly one personality (no personality blending in MVP).
4. App saves speciesId and personalityId independently.
5. Avatar reacts using selected personality. Design persistence to support changing personality later.

## Data model
```json
{
  "plantId": "plant_001",
  "speciesId": "monstera_deliciosa",
  "avatarId": "monstera_v1",
  "personalityId": "comedian",
  "personalityVersion": 1,
  "relationship": {"level": 1, "xp": 0},
  "currentEmotion": "happy",
  "dialogueHistory": []
}
```
Never hardcode monstera = comedian.

## Dialogue library
At least 50 unique lines per archetype (400 total): 10 greetings/daily, 10 watering reactions, 10 care-condition reactions, 10 humorous, 5 relationship progression, 5 rare. The example lines above are illustrative and do not satisfy the full library requirement.

```json
{
  "id": "comedian_water_001",
  "personalityId": "comedian",
  "event": "watered",
  "emotion": "excited",
  "animation": "happy_bounce",
  "text": {
    "en": "Water! My favorite indoor swimming pool!",
    "ru": "Вода! Мой любимый домашний бассейн!"
  },
  "cooldownHours": 48,
  "weight": 1
}
```
Select by event, personality, care state and cooldown; prevent frequent repeats; prioritize critical care notices. Support localization. Avoid claims of measured moisture, growth, or light levels without actual data.

## Events
app_open, avatar_tap, watered, needs_water, overwatered, low_light, new_leaf (only when confirmed), relationship_level_up, user_return, idle_interaction.

Same event, different character:
- Comedian / needs_water: «Кажется, мой внутренний бассейн закрыли на ремонт!»
- Grump / needs_water: «Вода. Слышал о такой штуке?»
- Philosopher / needs_water: «Без воды нет жизни. А у меня ещё много вопросов.»
- Hypochondriac / needs_water: «Я превращаюсь в гербарий!»

## Emotion & animation integration
Supported emotions: happy, sad, angry, worried, calm, excited, curious, sleepy, smug, relieved.
Species avatar owns available animation primitives; personality adjusts expression, intensity and selection. Use existing multilayer avatar infrastructure and map generic emotion/action IDs through a species-specific adapter. Do not duplicate avatar assets for each personality.

## Suggested modules (adapt to existing repo)
- PlantSpecies: SpeciesRegistry, CareProfiles, AvatarDefinitions
- PersonalitySystem: PersonalityRegistry, PersonalityProfiles, PersonalitySelection
- DialogueSystem: DialogueLibrary, DialogueSelector, EventHandler, RepetitionControl
- AnimationSystem: EmotionController, AvatarAnimationAdapter
- RelationshipSystem: Experience, Levels

## MVP acceptance criteria
- Any of eight personalities selectable for Monstera.
- Species visuals and care rules unchanged when personality changes.
- Selected personality persists across app restarts.
- Dialogue and emotion align with selected archetype.
- Minimum 400 unique localized dialogue entries; repetition control.
- Event reactions do not fabricate sensor readings.
- No mandatory paid AI service.
- Other plant species can reuse all personalities without changing core logic.
- Tests cover independence, persistence, selection, and events.

## Codex instructions
Inspect repository architecture before editing. Identify existing avatar, animation, care, storage and dialogue modules. Propose a short integration plan, then implement incrementally using existing components. Preserve existing functionality. Add tests and concise documentation. Do not merge to main automatically.

## Future (not required for MVP)
AI conversations with persistent memory, personality blending, richer RPG progression, additional species (target ~10–12).
