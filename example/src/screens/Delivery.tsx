import { BottomBar } from '../components/BottomBar';
import { Button } from '../components/Button';
import { Choice, Field, SelectField } from '../components/Field';
import { Screen } from '../components/Screen';
import { TopBar } from '../components/TopBar';
import css from './screens.module.css';

export interface DeliveryProps {
  addresses: { label: string; street: string }[];
  times: string[];
}

export function Delivery({ addresses, times }: DeliveryProps) {
  return (
    <Screen top={<TopBar title="Delivery" back />} bottom={<BottomBar><Button>Continue</Button></BottomBar>}>
      <fieldset>
        <legend><h2 className={css.heading}>Where to?</h2></legend>
        <div className={css.group}>
          {addresses.map(({ label, street }, i) => <Choice key={label} name="address" label={label} detail={street} defaultChecked={i === 0} />)}
        </div>
      </fieldset>
      <div style={{ padding: '4px 20px 0' }}><Button look="quiet">Add an address</Button></div>
      <h2 className={css.heading}>When?</h2>
      <div className={css.group}><SelectField label="Time" options={times} /></div>
      <h2 className={css.heading}>Anything the rider should know?</h2>
      <div className={css.group}><Field label="Note" defaultValue="Blue door, ring twice" /></div>
    </Screen>
  );
}
