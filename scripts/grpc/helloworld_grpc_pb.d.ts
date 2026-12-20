import {MethodDefinition, ServiceClientConstructor} from "@grpc/grpc-js";
import {HelloReply, HelloRequest} from "./helloworld_pb.js";

export const GreeterService: {
  sayHello: MethodDefinition<HelloRequest, HelloReply>,
};

export const GreeterClient: ServiceClientConstructor;
