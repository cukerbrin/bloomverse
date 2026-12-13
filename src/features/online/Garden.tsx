import { pilotEvent } from './pilot';
import { LockKeyhole, Plus, Sprout, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { roster } from '../roster';
import { avatars, confirmResult, readResult, speciesOptions, type Avatar, type Plant, type Species } from './api';
import type { CommunityProps } from './contracts';
import { speciesLabel } from './copy';
import { gameCopy, type GameCopy } from './gameCopy';
import { GardenRoom } from './GameRoom';
import { useOnlineAction } from './hooks';
import { PlantAvatar, Problem, ScreenHeading } from './parts';



type GardenProps = CommunityProps & {
  refresh: () => void;
  selectPlant: (id: string) => void;
};

function NewPlant({ client, copy, language, close, created }: Pick<CommunityProps, 'client' | 'copy' | 'language'> & {
  close?: () => void; created: (id: string) => void;
}) {
  const [customName, setCustomName] = useState<string>();
  const [species, setSpecies] = useState<Species>('Фикус');
  const [avatar, setAvatar] = useState<Avatar>('fred');
  const name = customName ?? (language === 'ru' ? roster[avatar].name : roster[avatar].nameEn);
  const action = useOnlineAction();
  return (
    <section className="bv-card">
      <h2>{copy.addPlant}</h2>
      <p>{copy.newPrivate}</p>
      <form className="bv-form" onSubmit={async (event) => {
        event.preventDefault();
        await action.run(async () => {
          const id = await readResult<string>(client.rpc('bv_create_plant', {
            p_name: name.trim(), p_species: species, p_avatar: avatar,
          }));
          setCustomName(undefined);
          pilotEvent('first_plant_created');
          created(id);
        });
      }}>
        <div className="bv-form-grid">
          <label>{copy.plantName}<input name="name" value={name} autoComplete="off" onChange={(event) => setCustomName(event.target.value)} maxLength={28} required /></label>
          <label>{copy.species}<select name="species" value={species} onChange={(event) => {
            const selected = event.target.value as Species;
            setSpecies(selected);
            const matching = avatars.find((candidate) => roster[candidate].species === selected);
            if (matching) setAvatar(matching);
          }}>
            {speciesOptions.map((option) => <option key={option.value} value={option.value}>{copy[option.label]}</option>)}
          </select></label>
        </div>
        <fieldset className="bv-avatar-options">
          <legend>{copy.avatar}</legend>
          {avatars.map((candidate) => {
            const profile = roster[candidate];
            const label = language === 'ru' ? profile.name : profile.nameEn;
            const speciesOption = speciesOptions.find((option) => option.value === profile.species);
            const description = speciesOption ? copy[speciesOption.label] : profile.species;
            return (
              <label key={candidate} title={description}>
                <input
                  type="radio" name="avatar" value={candidate} checked={avatar === candidate}
                  aria-label={label + ' · ' + description}
                  onChange={() => {
                    setAvatar(candidate);
                    if (species !== 'Другое' && speciesOption) setSpecies(speciesOption.value);
                  }}
                />
                <PlantAvatar plant={{ avatar: candidate }} />
                <span>{label}</span>
              </label>
            );
          })}
        </fieldset>
        {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
        <div className="bv-row">
          <button className="bv-button bv-primary" type="submit" disabled={action.busy || !name.trim()}>{action.busy ? copy.saving : copy.createPlant}</button>
          {close && <button className="bv-button bv-secondary" type="button" onClick={close} disabled={action.busy}>{copy.cancel}</button>}
        </div>
      </form>
    </section>
  );
}

function PlantCard({ plant, copy, client, refresh, game }: Pick<GardenProps, 'copy' | 'client' | 'refresh'> & { plant: Plant; game: GameCopy }) {
  const action = useOnlineAction();
  const rename = useOnlineAction();
  const [draftName, setDraftName] = useState<string>();
  const Visibility = plant.is_public ? UsersRound : LockKeyhole;
  return (
    <article className="bv-card bv-plant-card">
      <div className="bv-person">
        <PlantAvatar className="bv-portrait" plant={plant} />
        <div><h3>{plant.name}</h3><p>{speciesLabel(copy, plant.species)}</p></div>
      </div>
      <span className="bv-visibility"><Visibility size={15} aria-hidden="true" />{plant.is_public ? copy.public : copy.private}</span>
      <div className="bv-row">
        <Link className="bv-button bv-secondary" to={'/online/profile/' + plant.id}>{game.profile}</Link>
        {draftName === undefined && (
          <button type="button" className="bv-button bv-secondary" disabled={action.busy} onClick={() => setDraftName(plant.name)}>{copy.renamePlant}</button>
        )}
        <button type="button" className="bv-button bv-secondary" disabled={action.busy || rename.busy} onClick={async () => {
          if (!window.confirm(plant.is_public ? copy.privateConfirm : copy.publicConfirm)) return;
          if (await action.run(() => readResult(client.rpc('bv_set_plant_public', { p_plant_id: plant.id, p_is_public: !plant.is_public })))) refresh();
        }}>{action.busy ? copy.saving : plant.is_public ? copy.makePrivate : copy.makePublic}</button>
      </div>
      {draftName !== undefined && (
        <form className="bv-form" onSubmit={async (event) => {
          event.preventDefault();
          const nextName = draftName.trim();
          if (rename.busy || !nextName || nextName === plant.name) return;
          if (await rename.run(() => confirmResult(client.rpc('bv_rename_plant', {
            p_plant_id: plant.id, p_name: nextName,
          }), copy.serverError))) {
            setDraftName(undefined);
            refresh();
          }
        }}>
          <label>{copy.plantName}
            <input name="plant-display-name" value={draftName} onChange={(event) => setDraftName(event.target.value)}
              autoComplete="off" maxLength={28} required disabled={rename.busy} />
          </label>
          <div className="bv-row">
            <button type="submit" className="bv-button bv-primary"
              disabled={rename.busy || action.busy || !draftName.trim() || draftName.trim() === plant.name}>
              {rename.busy ? copy.saving : copy.savePlantName}
            </button>
            <button type="button" className="bv-button bv-secondary" disabled={rename.busy} onClick={() => {
              setDraftName(undefined);
              rename.setError(null);
            }}>{copy.cancel}</button>
          </div>
          {rename.error !== null && <Problem title={copy.serverError} error={rename.error} />}
        </form>
      )}
      {action.error !== null && <Problem title={copy.serverError} error={action.error} />}
    </article>
  );
}

export function Garden({ client, copy, language, ownPlants, activePlant, refresh, selectPlant }: GardenProps) {
  const [adding, setAdding] = useState(false);
  const noPlants = ownPlants.length === 0;
  const game = gameCopy[language];

  return (
    <div className={'bv-stack' + (activePlant ? ' bv-garden-with-plant' : '')}>
      <ScreenHeading title={copy.garden} tools={!noPlants && ownPlants.length < 5 && !adding && (
        <button type="button" className="bv-button bv-primary" onClick={() => setAdding(true)}><Plus size={18} aria-hidden="true" />{copy.addPlant}</button>
      )}>{copy.gardenIntro}</ScreenHeading>
      {activePlant ? (
        <GardenRoom client={client} copy={copy} language={language} plant={activePlant}>
          <label className="bv-active-picker"><span>{copy.choosePlant}</span><select value={activePlant.id} onChange={(event) => selectPlant(event.target.value)}>
            {ownPlants.map((plant) => <option value={plant.id} key={plant.id}>{plant.name} · {speciesLabel(copy, plant.species)}</option>)}
          </select></label>
        </GardenRoom>
      ) : <p className="bv-well bv-hint"><Sprout size={25} aria-hidden="true" />{copy.emptyGarden}</p>}
      {(noPlants || adding) && ownPlants.length < 5 && <NewPlant client={client} copy={copy} language={language} close={noPlants ? undefined : () => setAdding(false)} created={(id) => {
        selectPlant(id);
        setAdding(false);
        refresh();
      }} />}
      {ownPlants.length > 0 && <div className="bv-plant-grid">
        {ownPlants.map((plant) => <PlantCard key={plant.id} plant={plant} client={client} copy={copy} game={game} refresh={refresh} />)}
      </div>}
      {ownPlants.length === 5 && <p className="bv-well">{copy.limit}</p>}
    </div>
  );
}
