# Casino Transmediale

for transmediale 2027

## Installation notes

The domain isn’t hardcoded in the deploy path. It’s an argument to the installer, so changing it later is a one-argument change. To deploy, run this on the server (replace the email with your own):

./SocialPredict install -e production -d my-domain.com -m you@example.com

For a different domain later, change the -d value and point the new DNS record at your server.
