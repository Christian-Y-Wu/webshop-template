import { describe, expect, it } from 'vitest';
import { addressLines, parseCustomer } from './customer';

const valid = {
  email: 'a@b.dk', firstName: 'Ada', lastName: 'Holm', address: 'Nørregade 1',
  city: 'Odense', postalCode: '5000', country: 'dk',
};

describe('parseCustomer', () => {
  it('accepts a complete address and normalises the country', () => {
    const { customer, errors } = parseCustomer(valid);
    expect(errors).toEqual({});
    expect(customer.country).toBe('DK');
    expect(addressLines(customer)).toEqual(['Ada Holm', 'Nørregade 1', '5000 Odense', 'DK']);
  });
  it('names every missing field', () => {
    expect(Object.keys(parseCustomer({}).errors).sort()).toEqual(
      ['address', 'city', 'country', 'email', 'firstName', 'lastName'].sort(),
    );
  });
  it('asks for a state only where the post needs one', () => {
    expect(parseCustomer({ ...valid, country: 'US' }).errors.region).toBeTruthy();
    expect(parseCustomer(valid).errors.region).toBeUndefined();
  });
  it('does not insist on postal codes where they do not exist', () => {
    expect(parseCustomer({ ...valid, country: 'HK', postalCode: '' }).errors).toEqual({});
  });
  it('needs no address for digital orders', () => {
    const { errors } = parseCustomer({ email: 'a@b.dk', firstName: 'A', lastName: 'B' }, { address: false });
    expect(errors).toEqual({});
  });
  it('strips line breaks that could forge an email header', () => {
    expect(parseCustomer({ ...valid, firstName: 'Ada\r\nBcc: x@y.z' }).customer.firstName).not.toMatch(/[\r\n]/);
  });
});
