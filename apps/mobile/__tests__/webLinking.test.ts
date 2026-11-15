import { getPathFromState } from '@react-navigation/native';

import { linking, stripUnlinkedQuery } from '../src/navigation/navigationRef';

const pathOf = (name: string, params: Record<string, unknown>) =>
  linking.getPathFromState!({ routes: [{ name, params }] } as never, linking.config as never);

describe('web addresses', () => {
  it('keeps sign-in codes and tokens out of the address bar', () => {
    expect(pathOf('VerifyCode', { challengeToken: 'tok', email: 'a@b.c', mode: 'twoFactor' })).toBe('/VerifyCode');
    expect(pathOf('NewPassword', { code: '123456', email: 'a@b.c' })).toBe('/NewPassword');
  });

  it('keeps the query of linked screens', () => {
    expect(pathOf('PostDetail', { commentId: 'c1', postId: 'p1' })).toBe(
      getPathFromState({ routes: [{ name: 'PostDetail', params: { commentId: 'c1', postId: 'p1' } }] } as never, linking.config as never),
    );
    expect(stripUnlinkedQuery('/search?query=abc')).toBe('/search?query=abc');
    expect(stripUnlinkedQuery('/p/p1?commentId=c1')).toBe('/p/p1?commentId=c1');
  });
});
