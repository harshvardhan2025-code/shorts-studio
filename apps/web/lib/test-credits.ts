/** Credits can be added for free on a developer machine, or on a server that sets TEST_CREDITS=on. Never by default there. */
export const testCreditsOn = () => process.env.NODE_ENV !== 'production' || process.env.TEST_CREDITS === 'on'
