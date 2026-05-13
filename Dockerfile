FROM node:20-alpine

WORKDIR /app

COPY package.json ./
COPY src ./src
COPY tests ./tests
COPY jest.config.js ./

RUN npm install
RUN npm test

EXPOSE 3000
CMD ["npm", "start"]

