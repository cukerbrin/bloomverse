import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { GreenhouseGarden } from '../src/features/greenhouse/GreenhouseScreens';
import { greenhousePlants } from '../src/features/greenhouse/greenhousePlants';
import { PlantProfile } from '../src/features/greenhouse/PlantProfile';

it('suggests the selected avatar’s name until an owner edits it', () => {
  const showModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
  const close = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) { this.open = true; },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value(this: HTMLDialogElement) { this.open = false; },
  });
  try {
    const addPlant = vi.fn();
    render(<MemoryRouter><GreenhouseGarden plants={greenhousePlants} favorites={[]} plant={greenhousePlants[0]} giftOpened={false}
      badge={null} setBadge={vi.fn()} favorite={vi.fn()} addPlant={addPlant} canAddPlant /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Добавить растение/ }));

    const name = screen.getByRole('textbox', { name: 'Имя растения' });
    expect(screen.getAllByRole('radio')).toHaveLength(11);
    expect(name).toHaveValue('Фред');
    fireEvent.click(screen.getByRole('radio', { name: 'Гера' }));
    expect(name).toHaveValue('Гера');
    expect(screen.getByRole('combobox', { name: 'Вид растения' })).toHaveValue('Герань');

    fireEvent.change(name, { target: { value: 'Герочка' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Айви' }));
    expect(name).toHaveValue('Герочка');
    fireEvent.click(screen.getByRole('button', { name: 'Добавить в сад' }));
    expect(addPlant).toHaveBeenCalledWith({ name: 'Герочка', species: 'Эпипремнум', sprite: 'ivy' });
  } finally {
    if (showModal) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', showModal);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    if (close) Object.defineProperty(HTMLDialogElement.prototype, 'close', close);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  }
});

it('opens the starter profile name editor and passes the current plant identity to the store', () => {
  const starter = greenhousePlants[0];
  const renamePlant = vi.fn(() => 'saved' as const);
  render(<MemoryRouter><PlantProfile plant={starter} badge={null} notes={[]} addNote={vi.fn()} renamePlant={renamePlant} /></MemoryRouter>);

  fireEvent.click(screen.getByRole('button', { name: 'Переименовать' }));
  const name = screen.getByRole('textbox', { name: 'Имя растения' });
  expect(name).toHaveValue('Фред');
  fireEvent.change(name, { target: { value: 'Федя' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить имя' }));
  expect(renamePlant).toHaveBeenCalledWith(starter, 'Федя');
  expect(screen.queryByRole('textbox', { name: 'Имя растения' })).toBeNull();
});
