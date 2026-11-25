import { describe, expect, it } from 'vitest'
import {
  blockSize,
  formatIPv4,
  parseCidr,
  parseIPv4,
  splitBinary,
  toBinaryOctets,
} from '../src/lib/ipv4'

describe('parseIPv4 / formatIPv4', () => {
  it('convierte ida y vuelta', () => {
    expect(parseIPv4('192.168.50.0')).toBe(3232248320)
    expect(formatIPv4(3232248320)).toBe('192.168.50.0')
    expect(formatIPv4(parseIPv4('255.255.255.255') ?? -1)).toBe('255.255.255.255')
    expect(parseIPv4('0.0.0.0')).toBe(0)
  })

  it('rechaza IPv4 no estrictas', () => {
    for (const bad of ['192.168.050.1', '256.0.0.1', '1.2.3', '1.2.3.4.5', ' 1.2.3.4', '01.2.3.4', 'a.b.c.d']) {
      expect(parseIPv4(bad), bad).toBeNull()
    }
  })
})

describe('parseCidr', () => {
  it('interpreta red, prefijo y tamaño', () => {
    expect(parseCidr('172.16.0.0/23')).toEqual({ network: parseIPv4('172.16.0.0'), prefix: 23, size: 512 })
    expect(parseCidr('10.0.0.0/33')).toBeNull()
    expect(blockSize(30)).toBe(4)
    expect(blockSize(0)).toBe(2 ** 32)
  })
})

describe('toBinaryOctets', () => {
  it('escribe 32 bits agrupados por octeto', () => {
    expect(toBinaryOctets('192.168.50.0')).toBe('11000000.10101000.00110010.00000000')
    expect(toBinaryOctets('255.255.255.192')).toBe('11111111.11111111.11111111.11000000')
    expect(toBinaryOctets('0.0.0.1')).toBe('00000000.00000000.00000000.00000001')
  })

  it('lanza error con una IPv4 inválida', () => {
    expect(() => toBinaryOctets('300.1.1.1')).toThrow()
  })
})

describe('splitBinary', () => {
  it('corta dentro de un octeto (/26)', () => {
    expect(splitBinary('192.168.50.0', 26)).toEqual({
      network: '11000000.10101000.00110010.00',
      host: '000000',
    })
  })

  it('en un límite de octeto el punto queda en la parte de red (/24)', () => {
    expect(splitBinary('192.168.50.255', 24)).toEqual({
      network: '11000000.10101000.00110010.',
      host: '11111111',
    })
  })

  it('/23 y /30 sobre los fixtures', () => {
    expect(splitBinary('255.255.254.0', 23)).toEqual({
      network: '11111111.11111111.1111111',
      host: '0.00000000',
    })
    expect(splitBinary('172.16.1.179', 30)).toEqual({
      network: '10101100.00010000.00000001.101100',
      host: '11',
    })
  })

  it('extremos /0 y /32', () => {
    expect(splitBinary('10.0.0.0', 0).network).toBe('')
    expect(splitBinary('10.0.0.0', 32).host).toBe('')
  })

  it('concatenar ambas partes reproduce la dirección completa', () => {
    for (let prefix = 0; prefix <= 32; prefix++) {
      const { network, host } = splitBinary('172.16.1.180', prefix)
      expect(network + host).toBe(toBinaryOctets('172.16.1.180'))
      expect(network.replace(/\./g, '')).toHaveLength(prefix)
    }
  })

  it('rechaza prefijos fuera de rango', () => {
    expect(() => splitBinary('10.0.0.0', 33)).toThrow()
    expect(() => splitBinary('10.0.0.0', -1)).toThrow()
  })
})
