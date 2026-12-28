// The preview in a browser has no notifications.
export const CAN = true;
export const blocked = async () => false;
export const address = async (): Promise<string | null> => null;
export const keepAddress = async (_: string) => null;
export const forgetAddress = () => {};
export const renewAddress = async (_: string) => {};
export const useTapped = (_: boolean, __: (open: string) => void) => {};
